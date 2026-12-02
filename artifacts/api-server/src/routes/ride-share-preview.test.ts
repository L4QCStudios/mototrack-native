import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import { CreateRideSharePreviewResponse } from "@workspace/api-zod";
import router from "./redline";
import { meters, outside } from "../lib/social/geometry";

test("owner-only shared previews are read-only and enforce real audience boundaries", async t => {
  const prefix = "preview-fixture-" + randomUUID();
  const users = ["owner", "crew", "admin", "minor", "unknown"].map(s => prefix + s);
  const [owner, crew, admin, minor, unknown] = users as [string, string, string, string, string];
  const app = express(), failures: string[] = [];
  app.use(express.json({ limit: "16mb" }));
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
      { [Symbol.for("@clerk/express.auth")]: true }), log: { error({ err }: any) { failures.push(err?.message); } } }); next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const request = async (path: string, user: string | null = owner, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(user ? { "x-fixture-viewer": user } : {}), ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, headers: response.headers,
      body: response.headers.get("content-type")?.includes("json") ? await response.json() as any : await response.arrayBuffer() };
  };
  const points = Array.from({ length: 201 }, (_, i) => ({
    lat: 40.123456 + i * .0002, lng: -111.123456 + Math.sin(i / 7) * .00005,
    t: Date.now() - 500000 + i * 2000, accuracy: 4.123456, speed: 10.123456, heading: 12.345678,
  }));
  const centres = [points[0]!, points[100]!, points[200]!].map(p => ({ lat: p.lat, lng: p.lng, radius_m: 100 }));
  const rideId = randomUUID(), linkedPrivate = randomUUID(), linkedCrew = randomUUID();
  const mediaIds = [randomUUID(), randomUUID(), randomUUID()];
  const uris = mediaIds.map(id => "/api/redline/media/" + id);
  const snapshot = async () => (await pool.query("SELECT * FROM rides WHERE id=$1", [rideId])).rows[0];
  const preview = (audience: string, user: string | null = owner, extra = {}) =>
    request(`/rides/${rideId}/share-preview`, user, { audience, ...extra });
  const insertRide = async (id: string, uid: string, visibility: string, photos: string[] = []) => {
    await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,visibility,distance_mi,duration_min,max_speed_mph,
      simplified_route,route_points,photos,start_label,end_label,started_at,ended_at,counts_toward_limit)
      VALUES($1,$2,$3,'2026-11-20',$4,1.23456,5.6789,33.3333,$5::jsonb,$5::jsonb,$6,
        'PRIVATE START SENTINEL','PRIVATE END SENTINEL',now(),now(),false)`,
      [id, uid, prefix, visibility, JSON.stringify(points), photos]);
  };
  try {
    for (const user of users) {
      await pool.query("INSERT INTO redline_users(id,email,role) VALUES($1,$2,$3)", [user, user + "@example.invalid", user === admin ? "admin" : "user"]);
      await pool.query("INSERT INTO riders(id,created_by_id,display_name,handle,friend_code) VALUES($1,$2,'Preview rider',$3,$4)",
        [randomUUID(), user, randomUUID(), randomUUID()]);
      await pool.query("INSERT INTO privacy_settings(owner_id,birth_date) VALUES($1,$2)", [user, user === unknown ? null : user === minor ? `${new Date().getUTCFullYear() - 16}-01-01` : "1990-01-01"]);
    }
    await pool.query("INSERT INTO friendships(id,created_by_id,requester_id,recipient_id,status) VALUES($1,$2,$2,$3,'accepted')", [randomUUID(), owner, crew]);
    for (const zone of centres) await pool.query("INSERT INTO privacy_zones(id,owner_id,label,lat,lng,radius_m) VALUES($1,$2,'Private zone',$3,$4,$5)",
      [randomUUID(), owner, zone.lat, zone.lng, zone.radius_m]);
    for (const id of mediaIds) await pool.query("INSERT INTO redline_media(id,created_by_id,mime,base64) VALUES($1,$2,'image/png',$3)",
      [id, owner, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5j8AAAAASUVORK5CYII="]);
    await insertRide(rideId, owner, "private", uris);
    await insertRide(linkedPrivate, owner, "private", [uris[1]!]);
    await insertRide(linkedCrew, owner, "crew", [uris[2]!]);
    await pool.query("UPDATE riders SET avatar_url=$2 WHERE created_by_id=$1", [owner, uris[1]]);

    await t.test("authentication, strict inputs and owner authorization apply even to administrators", async () => {
      assert.equal((await preview("public", null)).status, 401);
      for (const other of [crew, admin]) assert.equal((await preview("public", other)).status, 404);
      for (const extra of [{ viewer_id: crew }, { publish: true }, { visibility: "public" }])
        assert.equal((await preview("public", owner, extra)).status, 400);
      assert.equal((await preview("everyone")).status, 400);
      assert.equal((await request(`/rides/${rideId}/share-preview`, owner, {})).status, 400);
      assert.equal((await request(`/rides/${rideId}/share-preview`, owner, { audience: "public" }, { "X-Share-Preview-Account": crew })).status, 403);
    });
    await t.test("a hypothetical Public card strips raw data, trims zones and does not publish", async () => {
      const before = await snapshot();
      const result = await preview("public");
      assert.equal(result.status, 200, failures.join());
      assert.match(result.headers.get("cache-control")!, /private.*no-store/);
      assert.match(result.headers.get("vary")!, /Authorization/);
      assert.match(result.headers.get("vary")!, /Cookie/);
      assert.deepEqual(CreateRideSharePreviewResponse.parse(result.body), result.body);
      assert.equal(result.body.status, "available"); assert.equal(result.body.saved_audience, "private");
      const card = result.body.ride, line = card.simplified_route;
      assert.equal(card.ride_date, "2026-11-20", "calendar dates must not become timestamp strings");
      assert.ok(line.length > 1 && line.length < points.length);
      assert.deepEqual(outside(line, centres), line);
      for (const p of line) {
        assert.ok(centres.every(z => meters(p, z) > z.radius_m));
        assert.ok(Math.abs(p.lat * 2000 - Math.round(p.lat * 2000)) < 1e-8);
        assert.ok(Object.keys(p).every(k => ["lat", "lng", "breakBefore"].includes(k)));
      }
      assert.ok(line.slice(1).some((p: any) => p.breakBefore), "the middle zone must not become a connecting chord");
      for (const key of ["route_points", "started_at", "ended_at", "start_label", "end_label", "min_lat", "birth_date", "visibility_revision", "preview_url"])
        assert.equal(JSON.stringify(result.body).includes('"' + key + '"'), false, key);
      assert.equal(JSON.stringify(result.body).includes("PRIVATE START SENTINEL"), false);
      assert.equal(JSON.stringify(result.body).includes(String(points[0]!.t)), false);
      assert.equal(JSON.stringify(result.body).includes(String(points[0]!.lat)), false);
      assert.equal(card.distance_mi, 1.2); assert.equal(card.duration_min, 6); assert.equal(card.max_speed_mph, 33);
      assert.equal(card.photo_url, uris[0]); assert.equal(card.rider_avatar, null);
      assert.equal(result.body.hidden_photo_count, 2);
      assert.deepEqual(await snapshot(), before, "including the audience revision and billing classification");
      assert.equal((await request("/entities/Ride/" + rideId, crew)).status, 404);
      assert.equal((await request(uris[0]!.replace("/api/redline", ""), crew)).status, 404);
    });
    await t.test("a fully hidden route never falls back to the owner's raw samples or trace", async () => {
      const before = await snapshot();
      await pool.query("UPDATE privacy_zones SET radius_m=5000 WHERE owner_id=$1", [owner]);
      try {
        const result = await preview("crew");
        assert.equal(result.body.status, "available");
        assert.deepEqual(result.body.ride.simplified_route, []);
        assert.deepEqual(result.body.ride.trace, []);
        assert.equal("route_points" in result.body.ride, false);
        assert.deepEqual(await snapshot(), before);
      } finally { await pool.query("UPDATE privacy_zones SET radius_m=100 WHERE owner_id=$1", [owner]); }
    });
    await t.test("Crew can preview same-owner Crew photos but never another private reference", async () => {
      const before = await snapshot();
      const result = await preview("crew");
      assert.equal(result.body.status, "available"); assert.equal(result.body.hidden_photo_count, 1);
      assert.equal(result.body.ride.photo_url, uris[0]); assert.equal(result.body.ride.rider_avatar, null);
      assert.deepEqual(await snapshot(), before);
      await pool.query("UPDATE rides SET photos=$2 WHERE id=$1", [rideId, [uris[1], uris[0], uris[2]]]);
      assert.equal((await preview("crew")).body.ride.photo_url, null, "do not promote a different photo into the original card");
    });
    await t.test("Crew projection does not borrow an arbitrary viewer's relationship with another owner", async () => {
      const otherRide = randomUUID();
      await insertRide(otherRide, admin, "crew", [uris[2]!]);
      try {
        await pool.query("UPDATE rides SET photos=$2 WHERE id=$1", [rideId, [uris[2]]]);
        const result = await preview("crew");
        assert.equal(result.body.ride.photo_url, null);
        assert.equal(result.body.hidden_photo_count, 1);
      } finally { await pool.query("DELETE FROM rides WHERE id=$1 AND created_by_id=$2", [otherRide, admin]); }
    });
    await t.test("Public projection equals the actual non-owner map and existing media permissions", async () => {
      await pool.query("UPDATE rides SET visibility='public',visibility_revision=$2,photos=$3 WHERE id=$1", [rideId, randomUUID(), uris]);
      const before = await snapshot(), result = await preview("public");
      const actual = await request("/entities/Ride/" + rideId, admin);
      assert.equal(actual.status, 200);
      for (const key of ["simplified_route", "trace", "distance_mi", "duration_min", "max_speed_mph"])
        assert.deepEqual(result.body.ride[key], actual.body[key], key);
      assert.equal((await request(uris[0]!.replace("/api/redline", ""), admin)).status, 200);
      assert.equal((await request(uris[1]!.replace("/api/redline", ""), admin)).status, 404);
      assert.equal((await request(uris[2]!.replace("/api/redline", ""), admin)).status, 404);
      assert.equal((await request(uris[2]!.replace("/api/redline", ""), crew)).status, 200);
      assert.deepEqual(await snapshot(), before);
      const privateView = await preview("private");
      assert.equal(privateView.body.status, "private"); assert.equal(privateView.body.ride, null);
      assert.deepEqual(await snapshot(), before);
    });
    await t.test("missing or minor age never becomes Public eligibility; Crew stays distinct", async () => {
      for (const uid of [minor, unknown]) {
        const id = randomUUID(); await insertRide(id, uid, "crew");
        const endpoint = `/rides/${id}/share-preview`;
        const result = await request(endpoint, uid, { audience: "public" });
        assert.equal(result.body.status, "age_restricted"); assert.equal(result.body.ride, null);
        assert.equal((await request(endpoint, uid, { audience: "crew" })).body.status, "available");
        assert.equal((await request(endpoint, uid, { audience: "private" })).body.status, "private");
        assert.equal((await pool.query("SELECT birth_date FROM privacy_settings WHERE owner_id=$1", [uid])).rows[0].birth_date == null, uid === unknown);
      }
    });
    await t.test("account restrictions and held content never show an available shared card", async () => {
      await pool.query("INSERT INTO community_restrictions(user_id) VALUES($1)", [owner]);
      assert.equal((await preview("crew")).body.status, "account_restricted");
      assert.equal((await preview("public")).body.ride, null);
      await pool.query("DELETE FROM community_restrictions WHERE user_id=$1", [owner]);
      const review = randomUUID();
      await pool.query("INSERT INTO community_content_reviews(id,owner_id,entity,fingerprint,summary,state) VALUES($1,$2,'Ride',$3,'Fixture review','held')",
        [review, owner, randomUUID()]);
      await pool.query("UPDATE rides SET community_review_id=$2 WHERE id=$1", [rideId, review]);
      assert.equal((await preview("crew")).body.status, "content_review");
      assert.equal((await preview("public")).body.ride, null);
      assert.equal((await preview("private")).body.status, "private");
      await pool.query("UPDATE rides SET is_deleted=true WHERE id=$1", [rideId]);
      assert.equal((await preview("public")).status, 404);
    });
  } finally {
    for (const table of ["rides", "riders", "friendships", "redline_media"])
      await pool.query(`DELETE FROM ${table} WHERE created_by_id=ANY($1::text[])`, [users]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [users]);
    assert.equal((await pool.query("SELECT id FROM rides WHERE created_by_id=ANY($1::text[])", [users])).rowCount, 0);
    await new Promise<void>(resolve => server.close(() => resolve())); await pool.end();
  }
});
