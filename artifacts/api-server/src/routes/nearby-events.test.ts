import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";
import { eventArea, searchEventAreas } from "../lib/event-areas";
import { validateFutureEvent } from "../lib/social/event-window";

test("event dates use the meeting timezone and historical location edits remain allowed", () => {
  const now = new Date("2026-11-29T00:30:00Z");
  assert.doesNotThrow(() => validateFutureEvent({ event_date: "2026-11-28", timezone: "America/Denver" }, {}, now));
  assert.throws(() => validateFutureEvent({ event_date: "2026-11-28", timezone: "UTC" }, {}, now), /already passed/);
  assert.doesNotThrow(() => validateFutureEvent({ location_lat: 41, location_lng: -111 },
    { id: "historical", event_date: "2001-01-01", timezone: "UTC" }, now));
  assert.throws(() => validateFutureEvent({ event_date: "2001-01-01" },
    { id: "future", event_date: "2099-06-02", timezone: "UTC" }, now), /already passed/);
});

test("regional event discovery uses public areas, spherical distance and account-owned lists", async t => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const host = `nearby-fixture-${randomUUID()}`, guest = `nearby-fixture-${randomUUID()}`;
  const ids: string[] = [];
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
      { [Symbol.for("@clerk/express.auth")]: true }), log: { error() {} } }); next();
  });
  app.use("/api/redline", router);
  app.use((e: any, _req: any, res: any, _next: any) => res.status(e.status ?? (e.name === "ZodError" ? 400 : 500)).json({ error: e.message }));
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline`;
  const request = async (path: string, uid?: string, method = "GET", data?: unknown) => {
    const response = await fetch(url + path, { method, headers: { "Content-Type": "application/json", ...(uid ? { "x-fixture-viewer": uid } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data) });
    return { status: response.status, body: await response.json() as any };
  };
  const seed = async (lat: number | null, lng: number | null, name = "Regional fixture") => {
    const id = randomUUID(); ids.push(id);
    await pool.query(`INSERT INTO events(id,created_by_id,title,event_date,location_lat,location_lng,region,timezone)
      VALUES($1,$2,$3,'2099-06-02',$4,$5,'Approximate fixture area','UTC')`, [id, host, name, lat, lng]); return id;
  };
  const mine = (items: any[]) => items.filter(e => e.created_by_id === host);
  try {
    for (const id of [host, guest]) await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Area fixture')", [id, `${id}@example.invalid`]);
    await t.test("city search resolves approximate areas and suggests the meeting area's timezone", async () => {
      assert.equal(searchEventAreas("salt lake")[0]?.timezone, "America/Denver");
      assert.equal(searchEventAreas("rome italy")[0]?.timezone, "Europe/Rome");
      assert.equal(eventArea(-1.29, 36.82).timezone, "Africa/Nairobi");
      const result = await request("/event-areas?query=salt%20lake");
      assert.equal(result.status, 200); assert.equal(result.body.items[0].label.includes("Salt Lake"), true);
      assert.equal((await request("/event-areas?lat=-1.29&lng=36.82")).body.items[0].timezone, "Africa/Nairobi");
    });
    let utah: string, italy: string, legacy: string;
    await t.test("nearby filters globally before pagination, preserves fields, and excludes unlocated legacy events", async () => {
      for (let n = 0; n < 105; n++) await seed(41.9, 12.5);
      italy = await seed(41.9, 12.5, "Italy only"); legacy = await seed(null, null, "Legacy area missing");
      utah = await seed(40.78, -111.93, "Utah local");
      const result = await request("/nearby-events?lat=40.78&lng=-111.93");
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert.equal(result.body.radius_km, 160);
      const rows = mine(result.body.items); assert.deepEqual(rows.map(e => e.id), [utah]);
      assert.equal(rows[0].title, "Utah local"); assert.equal(rows[0].event_date, "2099-06-02");
      assert.equal(rows[0].location_lat, 40.78); assert.equal(rows[0].distance_km, 0);
      const italyPages = [
        ...(await request("/nearby-events?lat=41.9&lng=12.5")).body.items,
        ...(await request("/nearby-events?lat=41.9&lng=12.5&page=2")).body.items,
      ];
      assert.ok(mine(italyPages).some(e => e.id === italy));
    });
    await t.test("160 km is enforced across countries, the date line and polar longitudes", async () => {
      const atDistance = (km: number) => 40.78 + km / 6371.0088 * 180 / Math.PI;
      const inside = await seed(atDistance(159.9), -111.93), outside = await seed(atDistance(160.1), -111.93);
      const rows = (await request("/nearby-events?lat=40.78&lng=-111.93")).body.items;
      assert.ok(rows.some((e: any) => e.id === inside)); assert.ok(!rows.some((e: any) => e.id === outside));
      const dateLine = await seed(0, -179.8), distant = await seed(0, -177);
      const crossing = (await request("/nearby-events?lat=0&lng=179.8")).body.items;
      assert.ok(crossing.some((e: any) => e.id === dateLine)); assert.ok(!crossing.some((e: any) => e.id === distant));
      const pole = await seed(89.9, 180);
      assert.ok((await request("/nearby-events?lat=89.9&lng=0")).body.items.some((e: any) => e.id === pole));
    });
    await t.test("bad/missing coordinates never become a global list or a zero-coordinate fallback", async () => {
      for (const query of ["", "?lat=40", "?lat=&lng=0", "?lat=91&lng=0", "?lat=0&lng=181", "?lat=NaN&lng=0"])
        assert.equal((await request("/nearby-events" + query)).status, 400, query);
    });
    await t.test("Going and hosted events survive travel and preserve older unlocated events", async () => {
      assert.equal((await request("/my-events")).status, 401);
      await pool.query("INSERT INTO event_rsvps(id,created_by_id,event_id) VALUES($1,$2,$3),($4,$2,$5)",
        [randomUUID(), guest, italy, randomUUID(), legacy]);
      const result = await request("/my-events", guest);
      assert.equal(result.status, 200); assert.deepEqual(new Set(result.body.items.map((e: any) => e.id)), new Set([italy, legacy]));
      assert.ok(result.body.items.every((e: any) => e.my_rsvp_id && e.going_count === 1));
      const first = await request("/my-events", host), second = await request("/my-events?page=2", host);
      assert.equal(first.body.has_more, true);
      assert.equal(new Set([...first.body.items, ...second.body.items].map((e: any) => e.id)).size, ids.length);
    });
    await t.test("new events reject past dates and missing meeting points before saving", async () => {
      const point = { location_lat: 40.78, location_lng: -111.93, timezone: "America/Denver" };
      const past = await request("/entities/Event", host, "POST", { ...point, title: "Past fixture", event_date: "2001-01-01" });
      assert.equal(past.status, 400); assert.match(past.body.error, /already passed/);
      const missing = await request("/entities/Event", host, "POST", { title: "No point fixture", event_date: "2099-06-02" });
      assert.equal(missing.status, 400); assert.match(missing.body.error, /meeting point/);
    });
    await t.test("event coordinates validate as a pair and an area edit does not change scheduled instants", async () => {
      const body = { title: "Future timed fixture", event_date: "2099-06-02", starts_at: "2099-06-02T10:00:00Z",
        ends_at: "2099-06-02T12:00:00Z", timezone: "Europe/Rome", location_lat: 41.9, location_lng: 12.5 };
      const created = await request("/entities/Event", host, "POST", body); assert.equal(created.status, 201, JSON.stringify(created.body));
      const id = created.body.id; ids.push(id);
      assert.equal((await request(`/entities/Event/${id}`, host, "PATCH", { location_lat: null })).status, 400);
      const edit = await request(`/entities/Event/${id}`, host, "PATCH", { location_lat: 40.78, location_lng: -111.93 });
      assert.equal(edit.status, 200); assert.equal(edit.body.location_lat, 40.78);
      assert.equal(new Date(edit.body.starts_at).toISOString(), new Date(body.starts_at).toISOString());
      assert.equal(edit.body.timezone, "Europe/Rome");
      assert.equal((await request(`/entities/Event/${id}`, guest, "PATCH", { location_lat: 0, location_lng: 0 })).status, 403);
    });
    await t.test("blocked hosts are excluded from nearby and account lists", async () => {
      await pool.query("INSERT INTO rider_blocks(owner_id,target_id) VALUES($1,$2)", [guest, host]);
      assert.equal(mine((await request("/nearby-events?lat=40.78&lng=-111.93", guest)).body.items).length, 0);
      assert.equal((await request("/my-events", guest)).body.items.length, 0);
    });
  } finally {
    await pool.query("DELETE FROM rider_blocks WHERE owner_id=ANY($1::text[]) OR target_id=ANY($1::text[])", [[host, guest]]);
    await pool.query("DELETE FROM event_rsvps WHERE event_id=ANY($1::text[])", [ids]);
    await pool.query("DELETE FROM events WHERE created_by_id=ANY($1::text[])", [[host, guest]]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [[host, guest]]);
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
