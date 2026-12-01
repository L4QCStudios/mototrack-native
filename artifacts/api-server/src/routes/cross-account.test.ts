import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";
import { catalogs } from "@workspace/i18n/catalogs";
import { liveRideNotificationSql, rideNotificationCopy, socialNotificationRoute } from "../lib/social/ride-notifications";

test("ride notification text covers every supported language and routes to the ride", () => {
  assert.deepEqual(Object.keys(rideNotificationCopy).sort(), Object.keys(catalogs).sort());
  for (const messages of Object.values(rideNotificationCopy)) {
    assert.equal(messages.length, 2);
    for (const message of messages) assert.match(message, /@\{handle\}/);
  }
  for (const kind of ["ride_cheer", "ride_comment"])
    assert.equal(socialNotificationRoute(kind, "fixture-ride"), "/rides/fixture-ride");
  assert.equal(socialNotificationRoute("group", "fixture-group"), "/groups/fixture-group");
  assert.equal(socialNotificationRoute("follow", "fixture-rider"), "/riders/fixture-rider");
});

test("cross-account feeds, crew, reactions and event commitments agree", async t => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const people = Array.from({ length: 3 }, () => `connections-test-${randomUUID()}`);
  const [owner, viewer, host] = people;
  const app = express();
  app.use(express.json());
  // Identity override exists only in this isolated HTTP test harness.
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
        { [Symbol.for("@clerk/express.auth")]: true }),
      log: { error() {} },
    });
    next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline`;
  const request = async (path: string, uid: string | null, method = "GET", data?: unknown) => {
    const r = await fetch(base + path, {
      method, headers: { "Content-Type": "application/json", ...(uid ? { "x-fixture-viewer": uid } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: r.status, body: r.status === 204 ? null : await r.json() as any };
  };
  const read = async (entity: string, uid: string | null, filter: object) =>
    request(`/entities/${entity}?limit=100&query=${encodeURIComponent(JSON.stringify(filter))}`, uid);
  const action = (uid: string, data: object) => request("/social/action", uid, "POST", data);
  const publicId = randomUUID(), crewId = randomUUID(), privateId = randomUUID();
  let eventId: string | undefined;
  try {
    for (const id of people) {
      await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Connections fixture')", [id, `${id}@example.invalid`]);
      await pool.query("INSERT INTO riders(id,created_by_id,display_name,friend_code) VALUES($1,$2,'Connections fixture',$3)", [randomUUID(), id, id.toUpperCase()]);
    }
    for (const [id, visibility] of [[publicId, "public"], [crewId, "crew"], [privateId, "private"]]) {
      await pool.query("INSERT INTO rides(id,created_by_id,title,ride_date,visibility) VALUES($1,$2,'Connections fixture',CURRENT_DATE,$3)", [id, owner, visibility]);
    }
    const ids = async (uid: string | null) => (await read("Ride", uid, { created_by_id: owner })).body.items.map((r: any) => r.id).sort();
    await t.test("unknown age is explained by an actual server visibility boundary, not lost rides", async () => {
      assert.deepEqual(await ids(owner), [publicId, crewId, privateId].sort());
      assert.deepEqual(await ids(viewer), []);
      assert.deepEqual(await ids(null), []);
    });
    await t.test("private age confirmation enables existing public rides without enabling passed discovery", async () => {
      assert.equal((await action(owner, { kind: "privacy.update", birth_date: "1990-01-01" })).status, 200);
      assert.deepEqual(await ids(viewer), [publicId]);
      assert.deepEqual(await ids(null), [publicId]);
      const bootstrap = await request("/data", viewer);
      assert.deepEqual(bootstrap.body.collections.Ride.filter((r: any) => r.created_by_id === owner).map((r: any) => r.id), [publicId]);
      const social = await request("/social", owner);
      assert.equal(social.body.settings.is_adult, true);
      assert.equal(social.body.settings.passed_discovery, false);
      const profile = (await read("Rider", viewer, { created_by_id: owner })).body.items[0];
      assert.equal(profile.birth_date, undefined);
      assert.equal(profile.friend_code, undefined);
    });
    await t.test("minor eligibility still prevents public account discovery", async () => {
      const minorDate = `${new Date().getUTCFullYear() - 10}-01-01`;
      assert.equal((await action(owner, { kind: "privacy.update", birth_date: minorDate })).status, 200);
      assert.deepEqual(await ids(viewer), []);
      assert.deepEqual(await ids(owner), [publicId, crewId, privateId].sort());
      assert.equal((await action(owner, { kind: "privacy.update", birth_date: "1990-01-01" })).status, 200);
    });
    await t.test("crossed requests produce one edge and only its recipient can accept", async () => {
      const results = await Promise.all([
        request("/entities/Friendship", owner, "POST", { requester_id: owner, recipient_id: viewer }),
        request("/entities/Friendship", viewer, "POST", { requester_id: viewer, recipient_id: owner }),
      ]);
      assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
      const edge = results.find(r => r.status === 201)!.body;
      assert.equal((await read("Friendship", host, {})).body.items.some((r: any) => r.id === edge.id), false);
      assert.equal((await request(`/entities/Friendship/${edge.id}`, host, "PATCH", { status: "accepted" })).status, 403);
      assert.equal((await request(`/entities/Friendship/${edge.id}`, edge.requester_id, "PATCH", { status: "accepted" })).status, 403);
      assert.equal((await request(`/entities/Friendship/${edge.id}`, edge.recipient_id, "PATCH", { status: "accepted" })).status, 200);
      assert.deepEqual(await ids(viewer), [publicId, crewId].sort());
      for (const uid of [owner, viewer])
        assert.equal((await read("Friendship", uid, { id: edge.id })).body.items[0].status, "accepted");
    });
    await t.test("reactions work across accounts but cannot target private rides", async () => {
      for (const entity of ["RideComment", "RideKudos"]) {
        assert.equal((await request(`/entities/${entity}`, viewer, "POST", { ride_id: privateId, body: "Hidden" })).status, 404);
        assert.equal((await request(`/entities/${entity}`, viewer, "POST", { ride_id: publicId, body: "Nice ride!" })).status, 201);
      }
      assert.equal((await read("RideComment", owner, { ride_id: publicId })).body.items.length, 1);
      assert.equal((await read("RideKudos", owner, { ride_id: publicId })).body.items.length, 1);
    });
    await t.test("cheers and comments notify only the owner without exposing ride or comment text", async () => {
      const rideMessages = (await request("/social", owner)).body.notifications.filter((n: any) => n.kind.startsWith("ride_"));
      assert.deepEqual(rideMessages.map((n: any) => n.kind).sort(), ["ride_cheer", "ride_comment"]);
      for (const n of rideMessages) {
        assert.equal(n.target_id, publicId);
        assert.equal(n.read, false);
        assert.doesNotMatch(n.message, /Nice ride!|latitude|longitude/);
      }
      assert.equal((await request("/social", viewer)).body.notifications.filter((n: any) => n.kind.startsWith("ride_")).length, 0);
      const comment = rideMessages.find((n: any) => n.kind === "ride_comment");
      assert.equal((await action(viewer, { kind: "notification.read", target_id: comment.id })).status, 200);
      assert.equal((await request("/social", owner)).body.notifications.find((n: any) => n.id === comment.id).read, false);
      assert.equal((await action(owner, { kind: "notification.read", target_id: comment.id })).status, 200);
      assert.equal((await request("/social", owner)).body.notifications.find((n: any) => n.id === comment.id).read, true);
      assert.equal((await request("/entities/RideKudos", viewer, "POST", { ride_id: publicId })).status, 409);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM social_notifications WHERE owner_id=$1 AND kind LIKE 'ride_%'", [owner])).rows[0].n, 2);
    });
    await t.test("self reactions do not notify and comment edits do not repeat alerts", async () => {
      assert.equal((await request("/entities/RideComment", owner, "POST", { ride_id: publicId, body: "Own comment" })).status, 201);
      assert.equal((await request("/entities/RideKudos", owner, "POST", { ride_id: publicId })).status, 201);
      const comment = (await read("RideComment", owner, { ride_id: publicId })).body.items.find((c: any) => c.created_by_id === viewer);
      assert.equal((await request(`/entities/RideComment/${comment.id}`, viewer, "PATCH", { body: "Edited text" })).status, 200);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM social_notifications WHERE owner_id=$1 AND kind LIKE 'ride_%'", [owner])).rows[0].n, 2);
    });
    await t.test("recipient language, removed comments and repeated cheer toggles are respected", async () => {
      await pool.query("UPDATE redline_users SET language='es' WHERE id=$1", [owner]);
      const created = await request("/entities/RideComment", host, "POST", { ride_id: publicId, body: "Private comment body" });
      assert.equal(created.status, 201);
      const notification = (await pool.query("SELECT * FROM social_notifications WHERE dedupe_key=$1", [`ride-comment:${created.body.id}`])).rows[0];
      assert.match(notification.message, /comentó tu ruta/);
      assert.doesNotMatch(notification.message, /Private comment body/);
      assert.equal((await request(`/entities/RideComment/${created.body.id}`, host, "DELETE")).status, 204);
      assert.equal((await request("/social", owner)).body.notifications.some((n: any) => n.id === notification.id), false);
      assert.equal((await pool.query(`SELECT 1 FROM social_notifications n WHERE n.id=$1 AND ${liveRideNotificationSql}`, [notification.id])).rowCount, 0);
      const cheer = (await read("RideKudos", owner, { ride_id: publicId })).body.items.find((k: any) => k.created_by_id === viewer);
      assert.equal((await request(`/entities/RideKudos/${cheer.id}`, viewer, "DELETE")).status, 204);
      assert.equal((await request("/entities/RideKudos", viewer, "POST", { ride_id: publicId })).status, 201);
      const rows = (await pool.query("SELECT * FROM social_notifications WHERE dedupe_key=$1", [`ride-cheer:${publicId}:${viewer}`])).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].push_state, "cancelled");
      await pool.query("UPDATE redline_users SET language='en' WHERE id=$1", [owner]);
    });
    await t.test("public events and one's own Going RSVP do not depend on profile discovery", async () => {
      const created = await request("/entities/Event", host, "POST", {
        title: "Connections fixture", event_date: "2099-06-02", timezone: "America/Denver",
        location_lat: 40.98, location_lng: -111.89,
        starts_at: "2099-06-02T10:00:00Z", ends_at: "2099-06-02T12:00:00Z",
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      eventId = created.body.id;
      const nearby = await request("/nearby-events?lat=40.98&lng=-111.89", viewer);
      assert.ok(nearby.body.items.some((r: any) => r.id === eventId));
      assert.equal((await request(`/entities/Event/${eventId}`, viewer)).status, 200);
      assert.equal((await request(`/social/events/${eventId}`, viewer)).status, 200);
      assert.equal((await read("Event", viewer, { id: eventId })).body.items.length, 1);
      const rsvp = await request("/entities/EventRsvp", viewer, "POST", { event_id: eventId });
      assert.equal(rsvp.status, 201);
      const rows = (await read("EventRsvp", viewer, { event_id: eventId })).body.items;
      assert.ok(rows.some((r: any) => r.id === rsvp.body.id));
      assert.equal((await read("EventRsvp", host, { event_id: eventId })).body.items.length, 0, "Unknown-age attendee profile stays hidden from non-crew");
      const mine = (await request("/my-events", viewer)).body.items.find((e: any) => e.id === eventId);
      assert.equal(mine.my_rsvp_id, rsvp.body.id);
      const from = Date.parse("2099-06-02T10:30:00Z"), to = Date.parse("2099-06-02T11:00:00Z");
      const suggestions = await request(`/social/event-suggestions?started_at=${from}&ended_at=${to}`, viewer);
      assert.ok(suggestions.body.some((e: any) => e.id === eventId), "A Going event remains available when linking a saved ride");
      assert.ok(!(await request("/nearby-events?lat=41.9&lng=12.5", viewer)).body.items.some((e: any) => e.id === eventId));
      assert.ok((await request("/my-events", viewer)).body.items.some((e: any) => e.id === eventId));
      assert.equal((await request(`/entities/EventRsvp/${rsvp.body.id}`, viewer, "DELETE")).status, 204);
      assert.ok(!(await request("/my-events", viewer)).body.items.some((e: any) => e.id === eventId));
    });
    await t.test("blocking revokes both directions and unblocking does not restore crew access", async () => {
      assert.equal((await action(viewer, { kind: "block", target_id: owner })).status, 200);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM social_notifications WHERE owner_id=$1 AND actor_id=$2", [owner, viewer])).rows[0].n, 0);
      assert.deepEqual(await ids(viewer), []);
      assert.equal((await request(`/entities/Ride/${publicId}`, viewer)).status, 404);
      assert.equal((await request("/entities/Friendship", owner, "POST", { requester_id: owner, recipient_id: viewer })).status, 404);
      assert.equal((await action(viewer, { kind: "unblock", target_id: owner })).status, 200);
      assert.deepEqual(await ids(viewer), [publicId]);
      assert.equal((await action(viewer, { kind: "block", target_id: host })).status, 200);
      assert.ok(!(await request("/nearby-events?lat=40.98&lng=-111.89", viewer)).body.items.some((e: any) => e.id === eventId));
      assert.equal((await request(`/entities/Event/${eventId}`, viewer)).status, 404);
      assert.equal((await request(`/social/events/${eventId}`, viewer)).status, 404);
      assert.equal((await request("/entities/EventRsvp", viewer, "POST", { event_id: eventId })).status, 404);
    });
    await t.test("deleted rides disappear from activity and fail push preflight", async () => {
      const created = await request("/entities/RideComment", host, "POST", { ride_id: publicId, body: "A final fixture comment" });
      assert.equal(created.status, 201);
      const notification = (await pool.query("SELECT id FROM social_notifications WHERE dedupe_key=$1", [`ride-comment:${created.body.id}`])).rows[0];
      assert.equal((await request(`/entities/Ride/${publicId}`, owner, "DELETE")).status, 204);
      assert.equal((await request("/social", owner)).body.notifications.some((n: any) => n.id === notification.id), false);
      assert.equal((await pool.query(`SELECT 1 FROM social_notifications n WHERE n.id=$1 AND ${liveRideNotificationSql}`, [notification.id])).rowCount, 0);
    });
  } finally {
    for (const table of ["ride_comments", "ride_kudos", "event_rsvps", "friendships", "rides", "events", "riders"])
      await pool.query(`DELETE FROM "${table}" WHERE created_by_id=ANY($1::text[])`, [people]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [people]);
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
  }
});
