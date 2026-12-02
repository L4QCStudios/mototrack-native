import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "../../routes/redline";
import { calendar, chooseMessage, due, INACTIVITY_MS, inactivityMessages, summerMessages } from "./policy";
import { inAccount, recordSuccessfulRide } from "./store";
import { runReminders, type PushMessage, type PushTransport, type Ticket } from "./dispatcher";
import { SILENT_PUSH_CHANNEL } from "./push-policy";

test("seasonal policy uses UTC and elapsed hours", () => {
  assert.equal(INACTIVITY_MS, 17.5 * 86400000);
  for (const date of ["2027-12-01", "2028-01-31", "2028-02-29", "2027-02-28"]) assert.equal(calendar(new Date(date)).winter, true);
  for (const date of ["2027-11-30", "2028-03-01", "2028-06-01"]) assert.equal(calendar(new Date(date)).winter, false);
  assert.equal(calendar(new Date("2028-05-31T19:00:00-05:00")).kickoff, true);
  assert.equal(calendar(new Date("2028-06-02")).kickoff, false);
  const baseline = new Date("2028-02-25T12:00:00Z");
  assert.equal(due(new Date(baseline.getTime() + INACTIVITY_MS - 1), baseline), false);
  assert.equal(due(new Date(baseline.getTime() + INACTIVITY_MS), baseline), true);
  assert.equal(due(new Date(), null), false);
  assert.ok(inactivityMessages.length >= 8 && summerMessages.length >= 8);
  for (const kind of ["summer", "inactivity"] as const) for (let previous = 0; previous < 8; previous++) {
    for (let selected = 0; selected < 7; selected++) assert.notEqual(chooseMessage(kind, previous, () => selected).index, previous);
  }
});

test("durable account reminders, authenticated ownership and provider failures", async t => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const prefix = `reminder-test-${randomUUID()}`;
  const owners: string[] = [];
  const before = (await pool.query("SELECT id,is_deleted,created_date,updated_date FROM rides ORDER BY id")).rows;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }), {
        [Symbol.for("@clerk/express.auth")]: true,
      }), log: { error() {} },
    });
    next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const request = async (path: string, owner?: string, method = "GET", body?: unknown, expectedOwner?: string) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method, headers: { "Content-Type": "application/json", ...(owner ? { "x-fixture-viewer": owner } : {}),
        ...(expectedOwner ? { "X-Reminder-Account": expectedOwner } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() as any };
  };
  const owner = async (enabled = true) => {
    const uid = `${prefix}-${owners.length}`; owners.push(uid);
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Reminder fixture')", [uid, `${uid}@example.invalid`]);
    await inAccount(uid, async c => {
      await c.query("UPDATE ride_reminder_accounts SET enabled=$2,opted_in_at='2026-01-01',last_saved_at='2026-01-01' WHERE owner_id=$1", [uid, enabled]);
    });
    return uid;
  };
  const device = async (uid: string, options: { platform?: "ios" | "android"; notification_channel?: typeof SILENT_PUSH_CHANNEL | null } = {}) => {
    const proof = { installation_id: randomUUID(), installation_secret: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "") };
    const input = { ...proof, platform: "ios", token: `ExponentPushToken[fixture_${randomUUID().replace(/-/g, "")}]`, ...options };
    assert.equal((await request("/reminders/installation", uid, "PUT", input)).status, 200);
    return input;
  };
  let clock = new Date("2028-04-01T12:00:00Z");
  let messages: PushMessage[] = [];
  let result: Ticket | Error = { status: "ok", id: randomUUID() };
  let receipt: Ticket | null = { status: "ok", id: "receipt" };
  const transport: PushTransport = {
    async send(message) { messages.push(message); if (result instanceof Error) throw result; return { ...result, ...(result.status === "ok" ? { id: randomUUID() } : {}) } as Ticket; },
    async receipts(ids) { return receipt ? Object.fromEntries(ids.map(id => [id, receipt!])) : {}; },
  };
  const run = (uids: string[]) => runReminders({ now: () => new Date(clock), onlyOwners: uids, transport });
  const state = async (uid: string) => (await pool.query("SELECT * FROM ride_reminder_accounts WHERE owner_id=$1", [uid])).rows[0];
  const deliveries = async (uid: string) => (await pool.query(`SELECT d.*,p.message,p.kind FROM ride_reminder_deliveries d
    JOIN ride_reminder_campaigns p ON p.id=d.campaign_id WHERE p.owner_id=$1 ORDER BY d.id`, [uid])).rows;
  const resetProvider = () => { messages = []; result = { status: "ok", id: randomUUID() }; receipt = { status: "ok", id: "receipt" }; clock = new Date("2028-04-01T12:00:00Z"); };
  try {
    await t.test("off by default, authenticated preferences and installation proof are isolated", async () => {
      const a = await owner(false), b = await owner(false);
      assert.equal((await request("/reminders")).status, 401);
      const settings = await request("/reminders", a);
      assert.equal(settings.body.enabled, false);
      assert.deepEqual(settings.body.excluded_months, [12, 1, 2]);
      assert.equal(settings.body.summer_kickoff, "06-01");
      assert.equal(settings.body.calendar_timezone, "UTC");
      assert.equal(settings.body.inactivity_hours, 420);
      const phone = await device(a);
      assert.equal((await request("/reminders/installation", b, "PUT", phone)).status, 409);
      assert.equal((await request("/reminders/installation", a, "PUT", { ...phone, installation_secret: "a".repeat(64) })).status, 403);
      assert.equal((await request("/reminders/presence", b, "POST", { ...phone, phase: "recording" })).status, 404);
      assert.equal((await request("/reminders", b, "PATCH", { enabled: true }, a)).status, 403);
      assert.equal((await request("/reminders", b)).body.enabled, false);
      await request("/reminders/detach", undefined, "POST", { ...phone, installation_secret: "b".repeat(64) });
      assert.equal((await request("/reminders", a)).body.registered_devices, 1);
      await request("/reminders/detach", undefined, "POST", phone);
      assert.equal((await request("/reminders", a)).body.registered_devices, 0);
      assert.equal((await request("/reminders/installation", b, "PUT", phone)).status, 200);
      await run([a, b]); assert.equal(messages.length, 0);
    });
    await t.test("silent channel upgrades preserve installations and legacy delivery", async () => {
      resetProvider();
      const uid = await owner();
      const upgraded = await device(uid, { platform: "android" });
      const legacy = await device(uid, { platform: "android" });
      const ios = await device(uid);
      const input = { ...upgraded, notification_channel: SILENT_PUSH_CHANNEL };
      assert.equal((await request("/reminders/installation", uid, "PUT", input)).status, 200);
      assert.equal((await request("/reminders", uid)).body.registered_devices, 3);
      assert.equal((await request("/reminders/installation", uid, "PUT", { ...input, notification_channel: "audible" })).status, 400);
      assert.equal((await request("/reminders/installation", uid, "PUT", { ...ios, notification_channel: SILENT_PUSH_CHANNEL })).status, 400);
      assert.equal((await request("/reminders/installation", uid, "PUT", { ...input, installation_secret: "0".repeat(64) })).status, 403);
      await run([uid]);
      assert.equal(messages.length, 3);
      for (const message of messages) {
        assert.equal(message.sound, null);
        assert.ok(message.title && message.body, "Silencing does not remove the visible alert");
        assert.equal(message.channelId, message.to === upgraded.token ? SILENT_PUSH_CHANNEL : "ride-reminders");
      }
      assert.ok(messages.some(m => m.to === legacy.token));
      // An older client can register without new fields; no token/installation is duplicated.
      assert.equal((await request("/reminders/installation", uid, "PUT", upgraded)).status, 200);
      const stored = (await pool.query("SELECT notification_channel FROM ride_reminder_installations WHERE id=$1", [upgraded.installation_id])).rows[0];
      assert.equal(stored.notification_channel, null);
      resetProvider();
    });
    await t.test("no-ride accounts start at first opt-in, not account creation or re-enable", async () => {
      const uid = await owner(false);
      await pool.query("UPDATE ride_reminder_accounts SET opted_in_at=NULL,last_saved_at=NULL WHERE owner_id=$1", [uid]);
      await device(uid);
      await request("/reminders", uid, "PATCH", { enabled: true });
      const original = (await state(uid)).opted_in_at;
      clock = new Date(original.getTime() + INACTIVITY_MS - 1);
      // Choose an active month while retaining the exact elapsed interval.
      await pool.query("UPDATE ride_reminder_accounts SET opted_in_at='2028-03-01T00:00:00Z' WHERE owner_id=$1", [uid]);
      clock = new Date("2028-03-18T11:59:59.999Z"); await run([uid]); assert.equal(messages.length, 0);
      clock = new Date("2028-03-18T12:00:00Z"); await run([uid]); assert.equal(messages.length, 1);
      await request("/reminders", uid, "PATCH", { enabled: false });
      await request("/reminders", uid, "PATCH", { enabled: true });
      assert.equal((await state(uid)).opted_in_at.toISOString(), "2028-03-01T00:00:00.000Z");
      resetProvider();
    });
    await t.test("inactivity recurs every 17.5 days without duplicate workers or catch-up bursts", async () => {
      const uid = await owner(); await device(uid); await device(uid);
      const start = clock.getTime();
      await run([uid]); assert.equal(messages.length, 2);
      clock = new Date(start + INACTIVITY_MS - 1); await run([uid]); assert.equal(messages.length, 2);
      clock = new Date(start + INACTIVITY_MS);
      await Promise.all([run([uid]), run([uid])]); assert.equal(messages.length, 4);
      assert.equal(messages[2].body, messages[3].body);
      assert.notEqual(messages[2].body, messages[0].body);
      // An overdue run sends only the current reminder, not all missed intervals.
      clock = new Date(start + 5 * INACTIVITY_MS); await run([uid]); assert.equal(messages.length, 6);
      clock = new Date(clock.getTime() + 86400000); await run([uid]); assert.equal(messages.length, 6);
      resetProvider();
    });
    await t.test("a new ride restarts the full 17.5-day clock across recurring campaigns", async () => {
      const uid = await owner(); await device(uid); await run([uid]); assert.equal(messages.length, 1);
      clock = new Date(clock.getTime() + 5 * 86400000);
      const saved = clock.getTime();
      await inAccount(uid, async c => {
        await recordSuccessfulRide(c, uid);
        // The worker uses an injected test clock; align the real save's timestamp with it.
        await c.query("UPDATE ride_reminder_accounts SET last_saved_at=$2 WHERE owner_id=$1", [uid, clock]);
      });
      clock = new Date(saved + INACTIVITY_MS - 1); await run([uid]); assert.equal(messages.length, 1);
      clock = new Date(saved + INACTIVITY_MS); await run([uid]); assert.equal(messages.length, 2);
      resetProvider();
    });
    await t.test("concurrent workers send once to each device with identical persisted wording", async () => {
      const uid = await owner(); await device(uid); await device(uid);
      await Promise.all([run([uid]), run([uid])]);
      assert.equal(messages.length, 2);
      assert.equal(messages[0].body, messages[1].body);
      assert.equal(messages[0].data.route, "/record");
      assert.equal(messages[0].data.owner_id, uid);
      assert.ok(!JSON.stringify(messages[0].data).includes("lat"));
      await run([uid]); assert.equal(messages.length, 2);
      clock = new Date(clock.getTime() + 900001); await run([uid]);
      assert.ok((await deliveries(uid)).every(d => d.state === "delivered"));
      resetProvider();
    });
    await t.test("winter dispatch and retries are suppressed; March gets no backlog", async () => {
      const uid = await owner(); await device(uid);
      for (const date of ["2027-12-01", "2028-01-01", "2028-02-29"]) {
        clock = new Date(date); await run([uid]);
      }
      assert.equal(messages.length, 0);
      clock = new Date("2028-03-01T12:00:00Z"); await run([uid]); await run([uid]);
      assert.equal(messages.length, 1);
      const retryUid = await owner(); await device(retryUid);
      result = { status: "error", details: { error: "MessageRateExceeded" } };
      clock = new Date("2028-11-30T23:59:00Z"); await run([retryUid]); assert.equal(messages.length, 2);
      clock = new Date("2028-12-01T00:02:00Z"); await run([retryUid]);
      assert.equal(messages.length, 2); assert.equal((await deliveries(retryUid))[0].state, "cancelled");
      resetProvider();
    });
    await t.test("June 1 kickoff includes active riders, is annual, and covers inactivity without next-day nagging", async () => {
      const active = await owner(), inactive = await owner();
      const activePhone = await device(active); await device(inactive);
      await pool.query("UPDATE ride_reminder_accounts SET last_saved_at='2028-06-01T00:00:00Z' WHERE owner_id=$1", [active]);
      clock = new Date("2028-06-01T12:00:00Z");
      await run([active, inactive]); await run([active, inactive]);
      assert.equal(messages.length, 2);
      const firstSummer = messages.find(message => message.to === activePhone.token)!.body;
      assert.ok((await deliveries(inactive)).every(d => d.kind === "summer"));
      clock = new Date("2028-06-02T12:00:00Z"); await run([active, inactive]); assert.equal(messages.length, 2);
      clock = new Date(new Date("2028-06-01T12:00:00Z").getTime() + INACTIVITY_MS - 1);
      await run([active, inactive]); assert.equal(messages.length, 2);
      clock = new Date(clock.getTime() + 1); await run([active, inactive]); assert.equal(messages.length, 4);
      clock = new Date("2029-06-01T12:00:00Z"); await run([active, inactive]); assert.equal(messages.length, 6);
      // Delivery UUID ordering is not rider ordering; compare the same phone.
      assert.notEqual(firstSummer, messages.filter(message => message.to === activePhone.token).at(-1)!.body);
      resetProvider();
    });
    await t.test("missed June kickoff expires instead of sending days later", async () => {
      const uid = await owner(); await device(uid);
      clock = new Date("2028-06-01T23:59:00Z");
      result = { status: "error", details: { error: "MessageRateExceeded" } };
      await run([uid]); assert.equal(messages.length, 1);
      clock = new Date("2028-06-02T00:05:00Z"); result = { status: "ok", id: "late" };
      await run([uid]); assert.equal(messages.length, 1);
      assert.equal((await deliveries(uid))[0].state, "cancelled");
      resetProvider();
    });
    await t.test("recording and paused devices suppress the whole account and resume safely", async () => {
      const uid = await owner(), phone = await device(uid); await device(uid);
      for (const phase of ["recording", "paused"]) {
        await request("/reminders/presence", uid, "POST", { ...phone, phase });
        await run([uid]); assert.equal(messages.length, 0);
      }
      await request("/reminders/presence", uid, "POST", { ...phone, phase: "idle" });
      await run([uid]); assert.equal(messages.length, 2);
      resetProvider();
    });
    await t.test("opt-out, token rotation, and sign-out cancel pending sends", async () => {
      for (const action of ["optout", "rotate", "detach"]) {
        const uid = await owner(), phone = await device(uid);
        result = { status: "error", details: { error: "MessageRateExceeded" } };
        await run([uid]); const count = messages.length;
        if (action === "optout") await request("/reminders", uid, "PATCH", { enabled: false });
        else if (action === "detach") await request("/reminders/detach", undefined, "POST", phone);
        else await request("/reminders/installation", uid, "PUT", { ...phone, token: `ExponentPushToken[rotated_${randomUUID().replace(/-/g, "")}]` });
        clock = new Date(clock.getTime() + 3600000);
        result = { status: "ok", id: "retry" };
        await run([uid]); assert.equal(messages.length, count);
      }
      resetProvider();
    });
    await t.test("new save resets shared activity; replay, edits, deletion, discard and failures do not", async () => {
      const uid = await owner(); await device(uid);
      result = { status: "error", details: { error: "MessageRateExceeded" } };
      await run([uid]);
      const old = await state(uid);
      const input = { title: "Reminder fixture ride", ride_date: "2001-01-01", distance_mi: 1, duration_min: 2, idempotency_key: randomUUID() };
      const saved = await request("/entities/Ride", uid, "POST", input);
      assert.equal(saved.status, 201);
      const updated = await state(uid);
      assert.notEqual(updated.period_key, old.period_key);
      assert.ok(updated.last_saved_at > old.last_saved_at);
      assert.equal((await request("/entities/Ride", uid, "POST", input)).status, 201);
      assert.equal((await state(uid)).period_key, updated.period_key);
      await request(`/entities/Ride/${saved.body.id}`, uid, "PATCH", { ride_date: "2029-09-09", title: "Edited" });
      await request(`/entities/Ride/${saved.body.id}`, uid, "DELETE");
      assert.equal((await state(uid)).last_saved_at.toISOString(), updated.last_saved_at.toISOString());
      const discarded = await request("/entities/Ride", uid, "POST", { ...input, idempotency_key: randomUUID(), distance_mi: 0, duration_min: 0 });
      assert.equal(discarded.body.discarded, true);
      const failed = await request("/entities/Ride", uid, "POST", { ...input, distance_mi: -1 });
      assert.equal(failed.status, 400);
      assert.equal((await state(uid)).period_key, updated.period_key);
      assert.equal((await deliveries(uid))[0].state, "cancelled");
      // A new period receives a different message, even when last ride is later soft deleted.
      await pool.query("UPDATE ride_reminder_accounts SET last_saved_at='2028-03-01' WHERE owner_id=$1", [uid]);
      result = { status: "ok", id: "new-period" }; await run([uid]);
      assert.equal(messages.length, 2); assert.notEqual(messages[0].body, messages[1].body);
      resetProvider();
    });
    await t.test("provider rejections retry at most three times; ambiguous sends never repeat", async () => {
      const uid = await owner(); await device(uid);
      result = { status: "error", details: { error: "MessageRateExceeded" } };
      for (let i = 0; i < 5; i++) { await run([uid]); clock = new Date(clock.getTime() + 3600000); }
      assert.equal(messages.length, 3); assert.equal((await deliveries(uid))[0].state, "failed");
      resetProvider();
      const uncertain = await owner(); await device(uncertain);
      result = new Error("Network response lost");
      await run([uncertain]); clock = new Date(clock.getTime() + 3600000); await run([uncertain]);
      assert.equal(messages.length, 1); assert.equal((await deliveries(uncertain))[0].state, "unknown");
      resetProvider();
    });
    await t.test("invalid tokens are removed from tickets and receipts; receipt lookups are bounded", async () => {
      const a = await owner(); await device(a);
      result = { status: "error", details: { error: "DeviceNotRegistered" } };
      await run([a]); assert.equal((await request("/reminders", a)).body.registered_devices, 0);
      resetProvider();
      const b = await owner(); await device(b);
      await run([b]); receipt = { status: "error", details: { error: "DeviceNotRegistered" } };
      clock = new Date(clock.getTime() + 900001); await run([b]);
      assert.equal((await request("/reminders", b)).body.registered_devices, 0);
      assert.equal((await deliveries(b))[0].state, "receipt_error");
      resetProvider();
      const c = await owner(); await device(c);
      await run([c]); receipt = null;
      for (let i = 0; i < 12; i++) { clock = new Date(clock.getTime() + 900001); await run([c]); }
      assert.equal((await deliveries(c))[0].state, "receipt_unknown");
      assert.equal(messages.length, 1);
      resetProvider();
    });
    await t.test("ride saves serialize with dispatch before the next device", async () => {
      const uid = await owner(); await device(uid); await device(uid);
      let first = true;
      let save: Promise<unknown> | null = null;
      const racing: PushTransport = { ...transport, async send(message) {
        messages.push(message);
        if (first) {
          first = false;
          // Starts during the first send; the user lock orders this save before the second device dispatch.
          save = inAccount(uid, async c => { await recordSuccessfulRide(c, uid); });
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        return { status: "ok", id: randomUUID() };
      } };
      await runReminders({ now: () => new Date(clock), onlyOwners: [uid], transport: racing });
      await save;
      assert.equal(messages.length, 1);
      resetProvider();
    });
    await t.test("opt-out during a send prevents delivery to the next device", async () => {
      const uid = await owner(); await device(uid); await device(uid);
      let first = true;
      let optout: Promise<unknown> | null = null;
      const racing: PushTransport = { ...transport, async send(message) {
        messages.push(message);
        if (first) {
          first = false;
          optout = request("/reminders", uid, "PATCH", { enabled: false });
          await new Promise(resolve => setTimeout(resolve, 30));
        }
        return { status: "ok", id: randomUUID() };
      } };
      await runReminders({ now: () => new Date(clock), onlyOwners: [uid], transport: racing });
      await optout;
      assert.equal(messages.length, 1);
      assert.equal((await state(uid)).enabled, false);
      resetProvider();
    });
    await t.test("a claimed send left by a crashed worker is not sent again", async () => {
      const uid = await owner(); await device(uid);
      result = { status: "error", details: { error: "MessageRateExceeded" } };
      await run([uid]); assert.equal(messages.length, 1);
      await pool.query(`UPDATE ride_reminder_deliveries SET state='dispatching' WHERE campaign_id IN
        (SELECT id FROM ride_reminder_campaigns WHERE owner_id=$1)`, [uid]);
      clock = new Date(clock.getTime() + 3600000); result = { status: "ok", id: "no-resend" };
      await run([uid]); assert.equal(messages.length, 1);
      resetProvider();
    });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.query("DELETE FROM rides WHERE created_by_id=ANY($1)", [owners]);
    await pool.query("DELETE FROM riders WHERE created_by_id=ANY($1)", [owners]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1)", [owners]);
    const after = (await pool.query("SELECT id,is_deleted,created_date,updated_date FROM rides ORDER BY id")).rows;
    assert.deepEqual(after, before, "Existing rides must remain unchanged");
    await pool.end();
  }
});
