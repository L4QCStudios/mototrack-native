import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";
import { OFFICIAL_EVENT_PUBLISHER_ID, requireOfficialPublisher } from "../lib/official-events";

test("official event publishing is account-granted and personal ownership stays private", async t => {
  assert.equal(process.env.NODE_ENV, "test");
  const owner = `official-fixture-${randomUUID()}`;
  const rider = `official-fixture-${randomUUID()}`;
  const admin = `official-fixture-${randomUUID()}`;
  const accounts = [owner, rider, admin];
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
        { [Symbol.for("@clerk/express.auth")]: true }),
      log: { error() {} },
    });
    next();
  });
  app.use("/api/redline", router);
  app.use((error: any, _req: any, res: any, _next: any) =>
    res.status(error.status ?? (error.name === "ZodError" ? 400 : 500)).json({ error: error.message }));
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline`;
  async function request(path: string, viewer?: string, method = "GET", body?: unknown) {
    const response = await fetch(base + path, {
      method, headers: { "Content-Type": "application/json", ...(viewer ? { "x-fixture-viewer": viewer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }
  const event = {
    title: "Synthetic event permission check", description: "Not an actual meetup.",
    event_date: "2099-06-02", starts_at: "2099-06-02T10:00:00Z",
    ends_at: "2099-06-02T12:00:00Z", timezone: "UTC",
    location_lat: 0, location_lng: 0,
  };
  let officialId = "", personalId = "";
  function brand(value: any, canManage: boolean) {
    assert.equal(value.is_official, true);
    assert.equal(value.organizer_name, "MotoTrack");
    assert.equal(value.organizer_id, OFFICIAL_EVENT_PUBLISHER_ID);
    assert.equal(value.created_by_id, OFFICIAL_EVENT_PUBLISHER_ID);
    assert.equal(value.can_manage, canManage);
    assert(!JSON.stringify(value).includes(owner), "The event DTO must not expose its actual creator.");
  }
  try {
    for (const id of accounts) await pool.query(`INSERT INTO redline_users
      (id,email,full_name,role,can_publish_official_events) VALUES($1,$2,'Synthetic account',$3,$4)`,
    [id, `${id}@example.invalid`, id === admin ? "admin" : "user", id === owner]);
    await t.test("ordinary, Pro and admin accounts cannot forge official publication", async () => {
      assert.equal((await request("/entities/Event", undefined, "POST", { ...event, is_official: true })).status, 401);
      for (const id of [rider, admin])
        assert.equal((await request("/entities/Event", id, "POST", { ...event, is_official: true })).status, 403);
      await pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at='2099-01-01' WHERE id=$1", [rider]);
      assert.equal((await request("/entities/Event", rider, "POST", {
        ...event, is_official: true, can_publish_official_events: true,
      })).status, 403);
      assert.equal((await request("/data", rider)).body.user.can_publish_official_events, false);
    });
    await t.test("the dedicated publisher can post officially or personally without changing stored ownership", async () => {
      const result = await request("/entities/Event", owner, "POST", {
        ...event, is_official: true, organizer_id: rider, organizer_name: "Untrusted name", can_manage: false,
      });
      assert.equal(result.status, 201, JSON.stringify(result.body));
      officialId = result.body.id; brand(result.body, true);
      const stored = (await pool.query("SELECT created_by_id,organizer_id,organizer_name,is_official FROM events WHERE id=$1", [officialId])).rows[0];
      assert.equal(stored.created_by_id, owner);
      assert.equal(stored.organizer_id, owner);
      assert.equal(stored.organizer_name, "MotoTrack");
      const personal = await request("/entities/Event", owner, "POST", {
        ...event, organizer_id: OFFICIAL_EVENT_PUBLISHER_ID, organizer_name: "MotoTrack",
      });
      assert.equal(personal.status, 201);
      personalId = personal.body.id;
      assert.equal(personal.body.is_official, false);
      assert.equal(personal.body.created_by_id, owner);
      assert.notEqual(personal.body.organizer_name, "MotoTrack");
    });
    await t.test("bootstrap, generic list/detail and shared-event responses preserve official attribution", async () => {
      for (const viewer of [undefined, rider, owner, admin]) {
        const detail = await request(`/entities/Event/${officialId}`, viewer);
        assert.equal(detail.status, 200); brand(detail.body, viewer === owner);
        const list = await request("/entities/Event?query=" + encodeURIComponent(JSON.stringify({ id: officialId })), viewer);
        brand(list.body.items[0], viewer === owner);
        const bootstrap = await request("/data", viewer);
        brand(bootstrap.body.collections.Event.find((e: any) => e.id === officialId), viewer === owner);
        const shared = await request(`/social/events/${officialId}`, viewer);
        assert.equal(shared.status, 200); brand(shared.body.event, viewer === owner);
      }
    });
    await t.test("nearby, My events and ride suggestions retain flags and owner management without leaking IDs", async () => {
      const nearby = await request("/nearby-events?lat=0&lng=0", rider);
      brand(nearby.body.items.find((e: any) => e.id === officialId), false);
      const mine = await request("/my-events", owner);
      brand(mine.body.items.find((e: any) => e.id === officialId), true);
      const joined = await request("/entities/EventRsvp", rider, "POST", { event_id: officialId });
      assert.equal(joined.status, 201);
      brand((await request("/my-events", rider)).body.items.find((e: any) => e.id === officialId), false);
      const suggestions = await request(`/social/event-suggestions?started_at=${+new Date(event.starts_at)}&ended_at=${+new Date(event.ends_at)}`, rider);
      assert.equal(suggestions.status, 200);
      brand(suggestions.body.find((e: any) => e.id === officialId), false);
    });
    await t.test("public creator filters, counts and aggregates use the brand identity", async () => {
      const query = encodeURIComponent(JSON.stringify({ id: officialId, created_by_id: owner }));
      assert.equal((await request("/entities/Event?query=" + query, rider)).body.items.length, 0);
      assert.equal((await request("/entities/Event/count?query=" + query, rider)).body, 0);
      const grouped = await request("/entities/Event/aggregate", rider, "POST", {
        query: { id: officialId }, groupBy: "created_by_id",
      });
      assert.equal(grouped.status, 200);
      assert.deepEqual(grouped.body.rows, [{ created_by_id: OFFICIAL_EVENT_PUBLISHER_ID, count: 1 }]);
      const brandQuery = encodeURIComponent(JSON.stringify({ id: officialId, organizer_id: OFFICIAL_EVENT_PUBLISHER_ID }));
      brand((await request("/entities/Event?query=" + brandQuery + "&sort=organizer_id", rider)).body.items[0], false);
    });
    await t.test("publisher cannot change after posting; location-only edits preserve the schedule", async () => {
      assert.equal((await request(`/entities/Event/${personalId}`, owner, "PATCH", { is_official: true })).status, 400);
      assert.equal((await request(`/entities/Event/${officialId}`, owner, "PATCH", { is_official: false })).status, 400);
      assert.equal((await request(`/entities/Event/${officialId}`, admin, "PATCH", { title: "Impersonated change" })).status, 403);
      assert.equal((await request(`/entities/Event/${officialId}`, rider, "PATCH", { title: "Impersonated change" })).status, 403);
      const moved = await request(`/entities/Event/${officialId}`, owner, "PATCH", {
        location_lat: 1, location_lng: 1, organizer_name: "Personal name", organizer_id: rider,
      });
      assert.equal(moved.status, 200, JSON.stringify(moved.body)); brand(moved.body, true);
      assert.equal(+new Date(moved.body.starts_at), +new Date(event.starts_at));
      assert.equal(moved.body.timezone, event.timezone);
    });
    await t.test("revoked grants prevent new publication and edits without deleting the event", async () => {
      await pool.query("UPDATE redline_users SET can_publish_official_events=false WHERE id=$1", [owner]);
      assert.equal((await request("/entities/Event", owner, "POST", { ...event, is_official: true })).status, 403);
      assert.equal((await request(`/entities/Event/${officialId}`, owner, "PATCH", { title: "After revocation" })).status, 403);
      brand((await request(`/entities/Event/${officialId}`, owner)).body, false);
      await assert.rejects(() => requireOfficialPublisher(pool, owner), /not available/);
      assert.equal((await request(`/entities/Event/${officialId}`, owner, "DELETE")).status, 204);
    });
  } finally {
    try {
      await pool.query("DELETE FROM event_rsvps WHERE created_by_id=ANY($1::text[]) OR event_id IN(SELECT id FROM events WHERE created_by_id=ANY($1::text[]))", [accounts]);
      await pool.query("DELETE FROM events WHERE created_by_id=ANY($1::text[])", [accounts]);
      await pool.query("DELETE FROM riders WHERE created_by_id=ANY($1::text[])", [accounts]);
      await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [accounts]);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  }
});
