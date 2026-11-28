import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import express from "express";
import { pool } from "@workspace/db";
import router from "../../routes/redline";
import { indexRide } from "../social/store";
import { eventCorroboration, processLeaderboardJobs } from "./proofs";
import { queueLeaderboardEvent } from "./queue";
import type { Point } from "../social/geometry";

const points = (start: number, seconds = 180, offset = 0): Point[] => Array.from({ length: seconds / 2 + 1 }, (_, n) => ({
  lat: 40 + offset, lng: -105 + n * 16 / (111195 * Math.cos(40 * Math.PI / 180)),
  t: start + n * 2000, accuracy: 5, speed: 8, heading: 90,
}));
test("event corroboration needs actual aligned travel within the advertised window", () => {
  const start = Date.now() - 600000, a = points(start), b = points(start, 180, .00005);
  assert.equal(eventCorroboration(a, b, new Date(start), new Date(start + 180000)).verified, true);
  assert.equal(eventCorroboration(a, a, new Date(start), new Date(start + 180000)).verified, false);
  assert.equal(eventCorroboration(a, points(start, 180, 1), new Date(start), new Date(start + 180000)).verified, false);
  assert.equal(eventCorroboration(a, b, new Date(start + 61000), new Date(start + 180000)).verified, false);
  assert.equal(eventCorroboration(a.map(p => ({ ...p, accuracy: undefined })), b, new Date(start), new Date(start + 180000)).verified, false);
  assert.equal(eventCorroboration(a, b, new Date(start + 3600000), new Date(start + 7200000)).verified, false);
});

test("global usage rankings reward verified rides and corroborated completed events, not creation spam", async t => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const owners: string[] = [], rideIds: string[] = [], eventIds: string[] = [];
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
      { [Symbol.for("@clerk/express.auth")]: true }), log: { error() {} } }); next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline`;
  const request = async (path: string, uid?: string, method = "GET", body?: unknown, expected?: string) => {
    const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json",
      ...(uid ? { "x-fixture-viewer": uid } : {}), ...(expected ? { "X-Leaderboard-Account": expected } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() as any };
  };
  const owner = async (birth: string | null = "1990-01-01") => {
    const id = `leaderboard-fixture-${randomUUID()}`; owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Leaderboard fixture')", [id, id + "@example.invalid"]);
    await pool.query("INSERT INTO riders(id,created_by_id,display_name,friend_code,region) VALUES($1,$2,$3,$1,$4)",
      [randomUUID(), id, "Rider " + owners.length, owners.length % 2 ? "Utah" : "Italy"]);
    if (birth) await pool.query("INSERT INTO privacy_settings(owner_id,birth_date) VALUES($1,$2)", [id, birth]);
    return id;
  };
  const board = async (uid: string, category = "rides", period = "all") => {
    const r = await request(`/leaderboard?category=${category}&period=${period}`, uid);
    assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body;
  };
  const join = async (uid: string, opt_in = true) => request("/leaderboard", uid, "PATCH", { opt_in });
  const ride = async (uid: string, start: number, eventId: string | null = null, offset = 0, valid = true) => {
    const id = randomUUID(); rideIds.push(id);
    const row = (await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,distance_mi,duration_min,
      visibility,event_id,route_points) VALUES($1,$2,'GPS fixture','1900-01-01',9999,999,'private',$3,$4) RETURNING *`,
    [id, uid, eventId, JSON.stringify(valid ? points(start, 180, offset) : [])])).rows[0];
    await indexRide(pool, row); return id;
  };
  const event = async (uid: string, start: number, end: number, created = start - 600000) => {
    const id = randomUUID(); eventIds.push(id);
    await pool.query(`INSERT INTO events(id,created_by_id,title,event_date,starts_at,ends_at,timezone,created_date)
      VALUES($1,$2,'Leadership fixture',$3,$4,$5,'UTC',$6)`,
    [id, uid, new Date(start).toISOString().slice(0, 10), new Date(start), new Date(end), new Date(created)]); return id;
  };
  const rsvp = async (uid: string, eventId: string, at: number) => {
    await pool.query("INSERT INTO event_rsvps(id,created_by_id,event_id,created_date) VALUES($1,$2,$3,$4)", [randomUUID(), uid, eventId, new Date(at)]);
  };
  const time = Date.now() - 3600000;
  try {
    await t.test("consent defaults off, requires adult eligibility, and cannot cross signed-in accounts", async () => {
      const a = await owner(), unknown = await owner(null), minor = await owner("2015-01-01");
      assert.equal((await request("/leaderboard")).status, 401);
      assert.equal((await board(a)).membership.opt_in, false);
      assert.equal((await join(unknown)).status, 403); assert.equal((await join(minor)).status, 403);
      assert.equal((await request("/leaderboard", a, "PATCH", { opt_in: true }, minor)).status, 403);
      assert.equal((await join(a)).status, 200); assert.equal((await board(a)).membership.opt_in, true);
      assert.equal((await join(a, false)).status, 200);
    });
    await t.test("only GPS-qualified sessions count; replays, manual totals and overlapping copies do not inflate usage", async () => {
      const uid = await owner(); await join(uid);
      await ride(uid, time); await ride(uid, time); await ride(uid, time + 120000);
      await ride(uid, time + 600000); await ride(uid, time + 1200000, null, 0, false);
      let b = await board(uid); assert.equal(b.self.count, 2);
      const old = new Date(); old.setUTCDate(0); old.setUTCHours(12, 0, 0, 0);
      await ride(uid, +old);
      assert.equal((await board(uid)).self.count, 3);
      assert.equal((await board(uid, "rides", "month")).self.count, 2);
      const row = b.entries.find((e: any) => e.rider_id === undefined);
      assert.equal(row, undefined);
      assert.ok(!/speed|route_points|latitude|longitude|event_id|owner_id/.test(JSON.stringify(b)));
    });
    await t.test("app-wide standings share ranks for equal counts and honor consent, blocks and age changes immediately", async () => {
      const a = await owner(), b = await owner(); await join(a); await join(b);
      await ride(a, time); await ride(b, time);
      let first = await board(a); const ra = first.self.rank;
      assert.equal((await board(b)).self.rank, ra);
      await ride(b, time + 600000);
      const globalRank = (await board(a)).self.rank;
      await pool.query("INSERT INTO rider_blocks(owner_id,target_id) VALUES($1,$2)", [a, b]);
      assert.equal((await board(a)).self.rank, globalRank, "blocking someone must not improve your global rank");
      const publicId = (await pool.query("SELECT id FROM riders WHERE created_by_id=$1", [b])).rows[0].id;
      assert.ok(!(await board(a)).entries.some((e: any) => e.rider_id === publicId));
      await join(b, false); assert.equal((await board(b)).self.rank, null);
      await join(b); await pool.query("UPDATE privacy_settings SET birth_date='2015-01-01' WHERE owner_id=$1", [b]);
      assert.equal((await board(b)).self.rank, null);
    });
    await t.test("event creation, host-only rides, late RSVPs and distant attendees earn no leadership credit", async () => {
      const host = await owner(), attendee = await owner(); await join(host);
      for (let n = 0; n < 20; n++) await event(host, time, time + 240000);
      const empty = await event(host, time, time + 240000);
      await ride(host, time, empty); assert.equal((await board(host, "events")).self.count, 0);
      const late = await event(host, time + 600000, time + 840000);
      await rsvp(attendee, late, time + 900000);
      await ride(host, time + 600000, late); await ride(attendee, time + 600000, late, .00005);
      const far = await event(host, time + 1200000, time + 1440000);
      await rsvp(attendee, far, time);
      await ride(host, time + 1200000, far); await ride(attendee, time + 1200000, far, 1);
      await processLeaderboardJobs(20); assert.equal((await board(host, "events")).self.count, 0);
    });
    await t.test("corroborated completed events count once and persist after raw GPS retention expires", async () => {
      const host = await owner(), attendee = await owner(); await join(host);
      const e = await event(host, time, time + 240000); await rsvp(attendee, e, time - 1000);
      const h = await ride(host, time, e), a = await ride(attendee, time, e, .00005);
      await Promise.all([processLeaderboardJobs(10), processLeaderboardJobs(10)]);
      assert.equal((await board(host, "events")).self.count, 1);
      await pool.query("DELETE FROM ride_points WHERE ride_id=ANY($1::text[])", [[h, a]]);
      assert.equal((await board(host, "events")).self.count, 1);
      await queueLeaderboardEvent(pool, e); await processLeaderboardJobs(10);
      assert.equal((await board(host, "events")).self.count, 1);
      await pool.query("UPDATE rides SET is_deleted=true WHERE id=$1", [a]);
      assert.equal((await board(host, "events")).self.count, 0);
    });
    await t.test("future events wait until completion and source changes revoke stale verification", async () => {
      const host = await owner(), attendee = await owner(); await join(host);
      const e = await event(host, time, Date.now() + 3600000); await rsvp(attendee, e, time - 1000);
      const h = await ride(host, time, e); await ride(attendee, time, e, .00005);
      await processLeaderboardJobs(10); assert.equal((await board(host, "events")).self.count, 0);
      await pool.query("UPDATE events SET ends_at=$2 WHERE id=$1", [e, new Date(time + 240000)]);
      await queueLeaderboardEvent(pool, e); await processLeaderboardJobs(10);
      assert.equal((await board(host, "events")).self.count, 1);
      await pool.query("UPDATE rides SET leaderboard_revision=leaderboard_revision+1 WHERE id=$1", [h]);
      assert.equal((await board(host, "events")).self.count, 0);
    });
    await t.test("overlapping duplicate event claims cannot turn one outing into multiple hosted credits", async () => {
      const host = await owner(), attendee = await owner(); await join(host);
      for (let n = 0; n < 3; n++) {
        const e = await event(host, time, time + 240000); await rsvp(attendee, e, time - 1000);
        await ride(host, time, e); await ride(attendee, time, e, .00005);
      }
      await processLeaderboardJobs(20);
      assert.equal((await board(host, "events")).self.count, 1);
    });
  } finally {
    await pool.query("DELETE FROM rider_blocks WHERE owner_id=ANY($1::text[]) OR target_id=ANY($1::text[])", [owners]);
    await pool.query("DELETE FROM event_rsvps WHERE event_id=ANY($1::text[])", [eventIds]);
    await pool.query("DELETE FROM events WHERE id=ANY($1::text[])", [eventIds]);
    await pool.query("DELETE FROM rides WHERE id=ANY($1::text[])", [rideIds]);
    await pool.query("DELETE FROM riders WHERE created_by_id=ANY($1::text[])", [owners]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [owners]);
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
