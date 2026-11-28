import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "../../routes/redline";
import { runReminders, type PushMessage, type Ticket } from "./dispatcher";
import { dueEvents, planEvents } from "./event-planner";

test("night-before events use account consent, event calendars and durable attendee delivery", async t => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const prefix = `event-reminder-fixture-${randomUUID()}`, owners: string[] = [];
  const before = (await pool.query("SELECT id,updated_date FROM rides ORDER BY id")).rows;
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
      { [Symbol.for("@clerk/express.auth")]: true }), log: { error() {} } }); next();
  });
  app.use("/api/redline", router);
  app.use((e: any, _req: any, res: any, _next: any) => res.status(e.status ?? 500).json({ error: e.message }));
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  async function request(path: string, owner?: string, method = "GET", body?: unknown, expected?: string) {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method, headers: { "Content-Type": "application/json", ...(owner ? { "x-fixture-viewer": owner } : {}),
        ...(expected ? { "X-Reminder-Account": expected } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() as any };
  }
  async function owner() {
    const id = `${prefix}-${owners.length}`; owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Event fixture')", [id, `${id}@example.invalid`]);
    const response = await request("/reminders", id); assert.equal(response.status, 200);
    return id;
  }
  const consent = async (uid: string, enabled = true) => {
    const result = await request("/reminders", uid, "PATCH", { event_enabled: enabled });
    assert.equal(result.status, 200); return result.body;
  };
  async function device(uid: string, timezone: string | null = "America/New_York") {
    const installation = { installation_id: randomUUID(), installation_secret: randomUUID().repeat(2) };
    const response = await request("/reminders/installation", uid, "PUT", {
      ...installation, timezone, platform: "android", token: `ExponentPushToken[${randomUUID()}]`, notification_channel: "mototrack-silent-v1",
    });
    assert.equal(response.status, 200); return installation;
  }
  let organizer: string;
  async function event(uid: string, day = "2027-12-10", starts: string | null = "2027-12-10T15:00:00Z", zone = "America/New_York") {
    const id = randomUUID();
    await pool.query(`INSERT INTO events(id,created_by_id,title,event_date,starts_at,timezone)
      VALUES($1,$2,'Fixture ride',$3,$4,$5)`, [id, organizer, day, starts, zone]);
    const response = await request("/entities/EventRsvp", uid, "POST", { event_id: id });
    assert.equal(response.status, 201, JSON.stringify(response.body)); return { id, rsvp: response.body.id };
  }
  let now = new Date("2027-12-10T00:00:00Z"), rateLimited = false;
  const messages: PushMessage[] = [];
  const transport = {
    async send(message: PushMessage): Promise<Ticket> {
      messages.push(message);
      return rateLimited ? { status: "error", details: { error: "MessageRateExceeded" } } : { status: "ok", id: randomUUID() };
    },
    async receipts() { return {}; },
  };
  const run = (uid: string) => runReminders({ onlyOwners: [uid], now: () => now, transport });
  const reset = () => { messages.length = 0; rateLimited = false; now = new Date("2027-12-10T00:00:00Z"); };
  try {
    organizer = await owner();
    await t.test("event consent defaults off, is authenticated and stays independent of other reminder preferences", async () => {
      const uid = await owner();
      assert.equal((await request("/reminders", uid)).body.event_enabled, false);
      assert.equal((await request("/reminders", undefined, "PATCH", { event_enabled: true })).status, 401);
      assert.equal((await request("/reminders", uid, "PATCH", { event_enabled: true }, organizer)).status, 403);
      const settings = await consent(uid);
      assert.equal(settings.event_enabled, true); assert.equal(settings.enabled, false); assert.equal(settings.garage_enabled, false);
      assert.equal((await request("/reminders", uid)).body.event_enabled, true);
      assert.equal((await request("/reminders", organizer)).body.event_enabled, false);
    });
    await t.test("phone-zone calendar subtraction handles DST, fractional offsets, UTC boundaries and legacy dates", async () => {
      const cases = [
        ["2027-03-14", "2027-03-14T14:00:00Z", "America/New_York", "2027-03-14T00:00:00Z", "2027-03-14T05:00:00Z"],
        ["2027-11-07", "2027-11-07T15:00:00Z", "America/New_York", "2027-11-06T23:00:00Z", "2027-11-07T04:00:00Z"],
        ["2027-12-10", "2027-12-10T17:00:00Z", "America/Denver", "2027-12-10T02:00:00Z", "2027-12-10T07:00:00Z"],
        ["2027-06-01", "2027-06-01T04:15:00Z", "Asia/Kathmandu", "2027-05-31T13:15:00Z", "2027-05-31T18:15:00Z"],
        ["2027-06-01", null, "UTC", "2027-05-31T19:00:00Z", "2027-06-01T00:00:00Z"],
      ] as const;
      const c = await pool.connect();
      try {
        for (const [day, starts, zone, due, expiry] of cases) {
          const uid = await owner(); await event(uid, day, starts, zone);
          assert.equal((await dueEvents(c, uid, new Date(+new Date(due) - 1), zone)).length, 0);
          const row = (await dueEvents(c, uid, new Date(due), zone))[0];
          assert.ok(row); assert.equal(row.reminder_day, day);
          assert.equal(row.due_at.toISOString(), new Date(due).toISOString());
          assert.equal(row.expires_at.toISOString(), new Date(expiry).toISOString());
          assert.equal((await dueEvents(c, uid, new Date(expiry), zone)).length, 0);
        }
        const uid = await owner(); await event(uid, "2027-12-10", null, "Invalid/Legacy");
        assert.equal((await dueEvents(c, uid, now, "UTC")).length, 0);
      } finally { c.release(); }
    });
    await t.test("Utah and Africa phones receive their own 7 PM reminder, not the event's zone", async () => {
      reset(); const uid = await owner(); await consent(uid);
      await device(uid, "America/Denver"); await device(uid, "Africa/Nairobi"); await event(uid);
      now = new Date("2027-12-09T15:59:59Z"); await run(uid); assert.equal(messages.length, 0);
      now = new Date("2027-12-09T16:00:00Z"); await run(uid); assert.equal(messages.length, 1);
      assert.match(messages[0].body, /6:00 PM/);
      now = new Date("2027-12-10T02:00:00Z"); await run(uid); assert.equal(messages.length, 2);
      assert.match(messages[1].body, /8:00 AM/);
      await run(uid); assert.equal(messages.length, 2);
    });
    await t.test("a known-unsent retry follows travel while an accepted reminder never replays", async () => {
      reset(); const uid = await owner(); await consent(uid); const phone = await device(uid, "Africa/Nairobi"); await event(uid);
      rateLimited = true; now = new Date("2027-12-09T16:00:00Z"); await run(uid); assert.equal(messages.length, 1);
      const moved = await request("/reminders/installation", uid, "PUT", {
        ...phone, timezone: "America/Denver", platform: "android", token: `ExponentPushToken[${randomUUID()}]`,
      });
      assert.equal(moved.status, 200); rateLimited = false;
      now = new Date("2027-12-09T16:02:00Z"); await run(uid); assert.equal(messages.length, 1);
      now = new Date("2027-12-10T02:00:00Z"); await run(uid); assert.equal(messages.length, 2);
      await pool.query("UPDATE ride_reminder_installations SET timezone='America/New_York' WHERE id=$1", [phone.installation_id]);
      await run(uid); assert.equal(messages.length, 2);
    });
    await t.test("crossing the date line keeps one occurrence identity despite different local event dates", async () => {
      reset(); const uid = await owner(); await consent(uid); const phone = await device(uid, "Pacific/Kiritimati");
      const e = await event(uid, "2027-01-02", "2027-01-02T12:00:00Z", "UTC");
      now = new Date("2027-01-02T05:00:00Z");
      const c = await pool.connect();
      try {
        const east = (await dueEvents(c, uid, now, "Pacific/Kiritimati", e.id))[0];
        const west = (await dueEvents(c, uid, now, "Pacific/Honolulu", e.id))[0];
        assert.equal(east.reminder_day, "2027-01-03"); assert.equal(west.reminder_day, "2027-01-02");
        assert.equal(east.occurrence_day, west.occurrence_day);
      } finally { c.release(); }
      await run(uid); assert.equal(messages.length, 1);
      await pool.query("UPDATE ride_reminder_installations SET timezone='Pacific/Honolulu' WHERE id=$1", [phone.installation_id]);
      await run(uid); assert.equal(messages.length, 1);
    });
    await t.test("unknown phone zones wait for registration and invalid timezone input is rejected", async () => {
      reset(); const uid = await owner(); await consent(uid); const phone = await device(uid, null); await event(uid);
      await run(uid); assert.equal(messages.length, 0);
      const body = { ...phone, platform: "android", token: `ExponentPushToken[${randomUUID()}]`, timezone: "Invalid/Zone" };
      assert.equal((await request("/reminders/installation", uid, "PUT", body)).status, 400);
      assert.equal((await request("/reminders/installation", uid, "PUT", { ...body, timezone: "America/New_York" })).status, 200);
      await run(uid); assert.equal(messages.length, 1);
    });
    await t.test("Going attendees receive silent winter reminders on every phone, once despite concurrent workers", async () => {
      reset(); const uid = await owner(), ev = await event(uid);
      await device(uid); await device(uid);
      await run(uid); assert.equal(messages.length, 0, "RSVP is not notification consent");
      await consent(uid);
      now = new Date("2027-12-09T23:59:59Z"); await run(uid); assert.equal(messages.length, 0);
      now = new Date("2027-12-10T00:00:00Z"); await Promise.all([run(uid), run(uid)]);
      assert.equal(messages.length, 2);
      for (const message of messages) {
        assert.equal(message.data.kind, "event-reminder"); assert.equal(message.data.owner_id, uid);
        assert.equal(message.data.route, `/events/${ev.id}`); assert.match(message.body, /Fixture ride.*10:00 AM EST/);
        assert.equal(message.sound, null); assert.equal(message.channelId, "mototrack-silent-v1");
        assert.equal(message.expiration, +now / 1000 + 3600);
      }
      await device(uid); await run(uid); assert.equal(messages.length, 3, "a later signed-in phone gets one delivery");
      await consent(uid, false); await consent(uid); await run(uid);
      assert.equal(messages.length, 3, "opt-out/re-opt-in never repeats accepted deliveries");
      assert.equal((await request(`/entities/EventRsvp/${ev.rsvp}`, uid, "DELETE")).status, 204);
      await request("/entities/EventRsvp", uid, "POST", { event_id: ev.id }); await run(uid);
      assert.equal(messages.length, 3, "withdrawing and rejoining never repeats accepted deliveries");
    });
    await t.test("withdrawn RSVPs cancel queued retries; rejoining revives only known-unsent delivery", async () => {
      reset(); const uid = await owner(), ev = await event(uid); await consent(uid); await device(uid);
      rateLimited = true; await run(uid); assert.equal(messages.length, 1);
      await request(`/entities/EventRsvp/${ev.rsvp}`, uid, "DELETE");
      rateLimited = false; messages.length = 0; now = new Date(+now + 180000); await run(uid);
      assert.equal(messages.length, 0);
      const states = await pool.query(`SELECT d.state FROM ride_reminder_deliveries d
        JOIN ride_reminder_campaigns p ON p.id=d.campaign_id WHERE p.owner_id=$1`, [uid]);
      assert.equal(states.rows[0].state, "cancelled");
      await request("/entities/EventRsvp", uid, "POST", { event_id: ev.id }); await run(uid);
      assert.equal(messages.length, 1);
    });
    await t.test("deleted events and opted-out accounts never dispatch queued reminders", async () => {
      for (const cancel of ["event", "consent"] as const) {
        reset(); const uid = await owner(), ev = await event(uid); await consent(uid); await device(uid);
        await planEvents(uid, now);
        if (cancel === "event") assert.equal((await request(`/entities/Event/${ev.id}`, organizer, "DELETE")).status, 204);
        else await consent(uid, false);
        await run(uid); assert.equal(messages.length, 0);
      }
    });
    await t.test("rescheduling invalidates an old night and sends on the new eve; pending content uses current details", async () => {
      reset(); const uid = await owner(), ev = await event(uid); await consent(uid); await device(uid);
      await planEvents(uid, now);
      await pool.query("UPDATE events SET event_date='2027-12-12',starts_at='2027-12-12T16:00:00Z',title='Updated ride' WHERE id=$1", [ev.id]);
      await run(uid); assert.equal(messages.length, 0);
      now = new Date("2027-12-12T00:00:00Z"); await run(uid);
      assert.equal(messages.length, 1); assert.match(messages[0].body, /Updated ride.*11:00 AM EST/);
      await run(uid); assert.equal(messages.length, 1);
    });
    await t.test("recording and paused suppression cannot leak a tomorrow reminder after local midnight", async () => {
      reset(); const uid = await owner(); await event(uid); await consent(uid); const install = await device(uid);
      await planEvents(uid, now);
      await request("/reminders/presence", uid, "POST", { ...install, phase: "recording" });
      await run(uid); assert.equal(messages.length, 0);
      await request("/reminders/presence", uid, "POST", { ...install, phase: "paused" });
      now = new Date("2027-12-10T04:59:00Z"); await run(uid); assert.equal(messages.length, 0);
      await request("/reminders/presence", uid, "POST", { ...install, phase: "idle" });
      now = new Date("2027-12-10T05:15:00Z"); await run(uid); assert.equal(messages.length, 0);
    });
    await t.test("nonattendees never receive an event campaign", async () => {
      reset(); const uid = await owner(); await consent(uid); await device(uid);
      await run(uid); assert.equal(messages.length, 0);
    });
    assert.deepEqual((await pool.query("SELECT id,updated_date FROM rides ORDER BY id")).rows, before);
  } finally {
    await pool.query("DELETE FROM event_rsvps WHERE created_by_id=ANY($1)", [owners]);
    await pool.query("DELETE FROM events WHERE created_by_id=ANY($1)", [owners]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1)", [owners]);
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
  }
});
