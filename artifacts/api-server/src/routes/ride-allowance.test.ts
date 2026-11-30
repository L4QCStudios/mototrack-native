import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import { readUsage, utcMonth, discardRecording, SHORT_RIDE_MESSAGE } from "../lib/ride-allowance";
import router from "./redline";
import { earnFixtureReward, fixtureIntent, fixtureQuery, fixtureKeys } from "../testing/admob";
import { processAdMobCallback } from "../lib/rewarded-ads/store";

test("monthly allowances, rewards and soft deletion are authoritative", async t => {
  assert.notEqual(process.env.NODE_ENV, "production", "Fixture tests must not run in production");
  const prefix = `allowance-test-${randomUUID()}`;
  const owners: string[] = [];
  const original = (await pool.query("SELECT id,is_deleted,counts_toward_limit,visibility,distance_mi FROM rides ORDER BY id")).rows;
  const app = express();
  app.use(express.json());
  // Isolated test app only. Production has no fixture authentication override.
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
  const request = async (path: string, owner?: string, method = "GET", data?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method, headers: { ...(owner ? { "x-fixture-viewer": owner } : {}), ...(data ? { "Content-Type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    const body = response.status === 204 ? null : response.headers.get("content-type")?.includes("application/json") ? await response.json() : await response.text();
    return { status: response.status, body: body as any };
  };
  const now = new Date(), { start, end, month } = utcMonth(now);
  const owner = async () => {
    const id = `${prefix}-${owners.length}`; owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Allowance fixture')", [id, `${id}@example.invalid`]);
    await pool.query("INSERT INTO privacy_settings(owner_id,birth_date) VALUES($1,'1990-01-01')", [id]);
    await pool.query("INSERT INTO riders(id,created_by_id,display_name,friend_code) VALUES($1,$2,'Allowance fixture',$3)", [randomUUID(), id, id]);
    return id;
  };
  const seed = async (uid: string, distance = 1, options: Record<string, unknown> = {}) => {
    const id = randomUUID();
    const row = { id, created_by_id: uid, title: prefix, ride_date: "2001-01-01", distance_mi: distance, ...options };
    const keys = Object.keys(row);
    await pool.query(`INSERT INTO rides(${keys.join(",")}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(",")})`, Object.values(row));
    return id;
  };
  const five = async (uid: string, count = 5) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) ids.push(await seed(uid));
    return ids;
  };
  const input = (extra: Record<string, unknown> = {}) => ({
    title: prefix, ride_date: now.toISOString().slice(0, 10), distance_mi: 1, duration_min: 2,
    idempotency_key: randomUUID(), ...extra,
  });
  const usage = async (uid: string) => {
    const result = await request("/usage", uid);
    assert.equal(result.status, 200);
    return result.body;
  };
  try {
    await t.test("free garages accept concurrent locked extras without replacing the usable bike", async () => {
      const uid = await owner();
      const add = (extra = {}) => request("/entities/Motorcycle", uid, "POST", { nickname: "Fixture bike", make: "Fixture", model: "Fixture", ...extra });
      const results = await Promise.all([add({ is_primary: true }), add({ is_primary: true })]);
      assert.deepEqual(results.map(r => r.status), [201, 201]);
      const bikes = (await pool.query("SELECT * FROM motorcycles WHERE created_by_id=$1", [uid])).rows;
      assert.equal(bikes.length, 2);
      assert.equal(bikes.filter(b => b.is_primary).length, 1);
      assert.equal(results.filter(r => !r.body.locked).length, 1);
      const primary = bikes.find(b => b.is_primary);
      assert.ok(primary);
      const locked = await add({ is_primary: true, subscription_status: "pro", pro_expires_at: "2099-01-01" });
      assert.equal(locked.status, 201);
      assert.equal(locked.body.locked, true);
      assert.equal(locked.body.is_primary, false);
      assert.equal(locked.body.make, undefined);
      assert.equal((await request(`/entities/Motorcycle/${locked.body.id}`, uid)).status, 404);
      assert.equal((await request(`/entities/Motorcycle/${locked.body.id}`, uid, "PATCH", { is_primary: true })).status, 403);
      assert.equal((await request("/entities/Ride", uid, "POST", input({ motorcycle_id: locked.body.id }))).status, 403);
      assert.equal((await pool.query("SELECT is_primary FROM motorcycles WHERE id=$1", [primary.id])).rows[0].is_primary, true);
      assert.equal((await request(`/entities/Motorcycle/${primary.id}`, uid, "PATCH", { nickname: "Updated at limit" })).status, 200);
      assert.equal((await request(`/entities/Motorcycle/${primary.id}`, uid, "DELETE")).status, 204);
      const another = await add({ notes: "Retained free extra", engine_cc: 1234 });
      assert.equal(another.status, 201); assert.equal(another.body.locked, true);
      const entries = (await request("/garage", uid)).body.bikes;
      assert.equal(entries.length, 3); assert.equal(entries.filter((b: any) => !b.locked).length, 1);
      assert.equal((await request(`/entities/Motorcycle/${locked.body.id}`, uid, "DELETE")).status, 204);
      await pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=clock_timestamp()+interval '1 day' WHERE id=$1", [uid]);
      const upgraded = (await request("/garage", uid)).body.bikes;
      assert.equal(upgraded.filter((b: any) => !b.locked).length, 2);
      assert.equal(upgraded.find((b: any) => b.id === another.body.id).motorcycle.notes, "Retained free extra");
      assert.equal(upgraded.find((b: any) => b.id === another.body.id).motorcycle.engine_cc, 1234);
      const other = await owner();
      assert.equal((await request("/entities/Motorcycle", other, "POST", { nickname: "Other account", make: "Fixture", model: "Fixture" })).status, 201);
    });
    await t.test("active Pro additions are usable while expired Pro additions are retained but locked", async () => {
      const uid = await owner();
      await pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=now()+interval '1 day' WHERE id=$1", [uid]);
      for (let i = 0; i < 3; i++) assert.equal((await request("/entities/Motorcycle", uid, "POST", { nickname: "Pro fixture", make: "Fixture", model: "Fixture" })).status, 201);
      await pool.query("UPDATE redline_users SET pro_expires_at=now()-interval '1 day' WHERE id=$1", [uid]);
      const extra = await request("/entities/Motorcycle", uid, "POST", { nickname: "Expired fixture", make: "Fixture", model: "Fixture", is_primary: true });
      assert.equal(extra.status, 201); assert.equal(extra.body.locked, true);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM motorcycles WHERE created_by_id=$1", [uid])).rows[0].n, 4);
    });
    await t.test("free additions pin the existing fallback even with future-dated legacy bikes", async () => {
      const uid = await owner();
      const first = await request("/entities/Motorcycle", uid, "POST", { nickname: "Legacy fixture", make: "Fixture", model: "Fixture" });
      await pool.query("UPDATE motorcycles SET is_primary=false,created_date='2099-01-01' WHERE id=$1", [first.body.id]);
      const next = await request("/entities/Motorcycle", uid, "POST", { nickname: "New fixture", make: "Fixture", model: "Fixture", is_primary: true });
      assert.equal(next.status, 201); assert.equal(next.body.locked, true);
      assert.deepEqual((await request("/garage", uid)).body.bikes.filter((b: any) => !b.locked).map((b: any) => b.id), [first.body.id]);
    });
    await t.test("expired extras are retained but unreadable and unusable, renewal restores them and deletion stays available", async () => {
      const uid = await owner(), stranger = await owner();
      const plan = async (active: boolean) => pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=clock_timestamp()+$2::interval WHERE id=$1", [uid, active ? '1 day' : '-1 second']);
      await plan(true);
      const ids: string[] = [];
      for (let n = 0; n < 3; n++) {
        const made = await request("/entities/Motorcycle", uid, "POST", {
          nickname: `Retained ${n}`, make: `SecretMake${n}`, model: `SecretModel${n}`, notes: `SecretNotes${n}`,
          engine_cc: 100 + n, oil_change_mi: 23 + n, tire_change_mi: 45 + n, is_primary: n === 2,
        });
        assert.equal(made.status, 201); ids.push(made.body.id);
      }
      const before = (await pool.query("SELECT * FROM motorcycles WHERE created_by_id=$1 ORDER BY id", [uid])).rows;
      const garage = async () => {
        const response = await request("/garage", uid); assert.equal(response.status, 200); return response.body.bikes as any[];
      };
      // Cancelling renewal does not revoke a still-active paid entitlement.
      assert.equal((await garage()).filter(b => !b.locked).length, 3);
      await plan(false);
      const expired = await garage();
      assert.equal(expired.length, 3);
      assert.deepEqual(expired.filter(b => !b.locked).map(b => b.id), [ids[2]]);
      for (const b of expired.filter(b => b.locked)) {
        assert.equal(b.tracked_mi, undefined); assert.equal(b.oil, undefined); assert.equal(b.tire, undefined);
        assert.deepEqual(Object.keys(b.motorcycle).sort(), ['created_by_id', 'created_date', 'id', 'is_primary', 'locked', 'nickname']);
        assert.equal((await request(`/entities/Motorcycle/${b.id}`, uid)).status, 404);
        assert.equal((await request(`/entities/Motorcycle/${b.id}`, undefined)).status, 404);
        assert.equal((await request(`/entities/Motorcycle/${b.id}`, uid, "PATCH", { notes: "bypass", is_primary: true })).status, 403);
        assert.equal((await request(`/garage/${b.id}/service`, uid, "POST", { service: "oil", expected_cycle: "forged" })).status, 403);
        assert.equal((await request("/entities/Ride", uid, "POST", input({ motorcycle_id: b.id }))).status, 403);
      }
      assert.equal((await request(`/entities/Motorcycle/${ids[2]}`, uid, "PATCH", { is_primary: false })).status, 403);
      const list = await request(`/entities/Motorcycle?query=${encodeURIComponent(JSON.stringify({ created_by_id: uid }))}`, uid);
      assert.deepEqual(list.body.items.map((b: any) => b.id), [ids[2]]);
      assert.equal((await request(`/entities/Motorcycle/count?query=${encodeURIComponent(JSON.stringify({ id: ids[0] }))}`, uid)).body, 0);
      const aggregate = await request("/entities/Motorcycle/aggregate", uid, "POST", { query: { created_by_id: uid }, groupBy: "model", sum: ["engine_cc"] });
      assert.deepEqual(aggregate.body.rows, [{ model: "SecretModel2", count: 1, sum_engine_cc: 102 }]);
      const bootstrap = await request("/data", uid);
      assert.deepEqual(bootstrap.body.collections.Motorcycle.filter((b: any) => b.created_by_id === uid).map((b: any) => b.id), [ids[2]]);
      assert.equal((await request(`/entities/Motorcycle/${ids[0]}`, stranger, "DELETE")).status, 403);
      const historic = await seed(uid, 12, { motorcycle_id: ids[0] });
      assert.equal((await request(`/entities/Ride/${historic}`, uid, "PATCH", { notes: "History stays editable" })).status, 200);
      assert.equal((await request(`/entities/Ride/${historic}`, uid, "PATCH", { motorcycle_id: ids[1] })).status, 403);
      assert.deepEqual((await pool.query("SELECT * FROM motorcycles WHERE created_by_id=$1 ORDER BY id", [uid])).rows, before);
      await plan(true);
      const renewed = await garage();
      assert.equal(renewed.filter(b => !b.locked).length, 3);
      for (const b of renewed) {
        const n = ids.indexOf(b.id);
        assert.equal(b.motorcycle.notes, `SecretNotes${n}`);
        assert.equal(b.motorcycle.engine_cc, 100 + n);
        assert.equal(b.oil.baseline_mi, 23 + n);
      }
      await plan(false);
      assert.equal((await request(`/entities/Motorcycle/${ids[1]}`, uid, "DELETE")).status, 204);
      assert.deepEqual((await garage()).filter(b => b.locked).map(b => b.id), [ids[0]]);
      assert.equal((await request(`/entities/Motorcycle/${ids[2]}`, uid, "DELETE")).status, 204);
      assert.deepEqual((await garage()).map(b => [b.id, b.locked]), [[ids[0], false]]);
      assert.equal((await pool.query("SELECT motorcycle_id FROM rides WHERE id=$1", [historic])).rows[0].motorcycle_id, ids[0]);
      assert.equal((await request(`/entities/Motorcycle/${ids[0]}`, uid, "PATCH", { notes: "Remaining free bike" })).status, 200);
    });
    await t.test("legacy defaults are additive and new endpoints require sign-in", async () => {
      const uid = await owner(), id = await seed(uid);
      const row = (await pool.query("SELECT * FROM rides WHERE id=$1", [id])).rows[0];
      assert.equal(row.is_deleted, false);
      assert.equal(row.counts_toward_limit, true);
      const user = (await pool.query("SELECT * FROM redline_users WHERE id=$1", [uid])).rows[0];
      assert.equal(user.subscription_status, "free");
      assert.equal(user.subscription_source, "none");
      assert.equal(user.pro_expires_at, null);
      assert.equal((await request("/usage")).status, 401);
      assert.equal((await request("/start-eligibility", undefined, "POST")).status, 401);
      assert.equal((await request("/rewards", undefined, "POST", { idempotency_key: "a", simulation_completed: true })).status, 410);
    });
    await t.test("usage requires every predicate and counts created instant, not ride date", async () => {
      const uid = await owner();
      await seed(uid, 0.5, { created_date: start });
      await seed(uid, 1);
      await seed(uid, 0.499999);
      await seed(uid, 1, { counts_toward_limit: false });
      await seed(uid, 1, { is_deleted: true });
      await seed(uid, 1, { created_date: new Date(start.getTime() - 1) });
      await seed(uid, 1, { created_date: end });
      const u = await usage(uid);
      assert.equal(u.used, 2); assert.equal(u.month, month); assert.equal(u.timezone, "UTC");
      assert.equal(u.next_reset_at, end.toISOString());
    });
    await t.test("five qualifying rides block starts and saves, without consuming a start credit", async () => {
      const uid = await owner(); await five(uid);
      const check = await request("/start-eligibility", uid, "POST");
      assert.equal(check.status, 200); assert.equal(check.body.can_start, false);
      const blocked = await request("/entities/Ride", uid, "POST", input({ counts_toward_limit: false, is_deleted: true }));
      assert.equal(blocked.status, 409); assert.equal(blocked.body.code, "RIDE_LIMIT_REACHED");
      assert.equal(blocked.body.usage.used, 5); assert.equal((await usage(uid)).used, 5);
    });
    await t.test("the discard rule uses all three strict, unrounded thresholds", async () => {
      const uid = await owner();
      const points = Array.from({ length: 10 }, (_, i) => ({ lat: 40, lng: -105, t: Date.now() + i }));
      for (const extra of [
        { distance_mi: 0.3, duration_min: 1, route_points: [] },
        { distance_mi: 0.3, duration_min: 0, route_points: points },
        { distance_mi: 0.499999999, duration_min: 1 },
      ]) {
        const r = await request("/entities/Ride", uid, "POST", input(extra));
        assert.equal(r.status, 201); assert.equal(r.body.counts_toward_limit, false);
        assert.equal(r.body.distance_mi, extra.distance_mi);
      }
      const exact = await request("/entities/Ride", uid, "POST", input({ distance_mi: 0.5, duration_min: 0, route_points: [] }));
      assert.equal(exact.status, 201); assert.equal(exact.body.counts_toward_limit, true);
      const discarded = await request("/entities/Ride", uid, "POST", input({ distance_mi: 0.3, duration_min: 59.999 / 60, route_points: points.slice(0, 9) }));
      assert.equal(discarded.status, 200); assert.equal(discarded.body.discarded, true);
      assert.equal(discarded.body.message, SHORT_RIDE_MESSAGE);
      assert.equal((await usage(uid)).used, 1);
      const count = (await pool.query("SELECT count(*)::int AS n FROM rides WHERE created_by_id=$1", [uid])).rows[0].n;
      assert.equal(count, 4);
      assert.equal(discardRecording(.3, 59.999, 9), true);
      assert.equal(discardRecording(.5, 0, 0), false);
      assert.equal(discardRecording(0, 60, 0), false);
      assert.equal(discardRecording(0, 0, 10), false);
    });
    await t.test("soft deletion refunds by count, preserves rows, hides all related reads", async () => {
      const uid = await owner(), ids = await five(uid), id = ids[0];
      const photo = randomUUID();
      await pool.query("INSERT INTO redline_media(id,created_by_id,mime,base64) VALUES($1,$2,'image/png','iVBORw0KGgo=')", [photo, uid]);
      await pool.query("UPDATE rides SET visibility='public',photos=$2 WHERE id=$1", [id, [`/api/redline/media/${photo}`]]);
      assert.equal((await request(`/media/${photo}`)).status, 200);
      const comment = await request("/entities/RideComment", uid, "POST", { ride_id: id, body: "Fixture" });
      const kudos = await request("/entities/RideKudos", uid, "POST", { ride_id: id });
      assert.equal((await usage(uid)).used, 5);
      assert.equal((await request(`/entities/Ride/${id}`, uid, "DELETE")).status, 204);
      assert.equal((await usage(uid)).used, 4);
      assert.equal((await request(`/entities/Ride/${id}`, uid, "DELETE")).status, 204);
      assert.equal((await usage(uid)).used, 4);
      assert.equal((await pool.query("SELECT is_deleted FROM rides WHERE id=$1", [id])).rows[0].is_deleted, true);
      for (const viewer of [uid, undefined]) {
        assert.equal((await request(`/entities/Ride/${id}`, viewer)).status, 404);
        assert.equal((await request(`/entities/RideComment/${comment.body.id}`, viewer)).status, 404);
        assert.equal((await request(`/entities/RideKudos/${kudos.body.id}`, viewer)).status, 404);
        const data = (await request("/data", viewer)).body;
        assert.ok(!data.collections.Ride.some((r: any) => r.id === id));
      }
      const query = { created_by_id: uid };
      assert.equal((await request(`/entities/Ride/count?query=${encodeURIComponent(JSON.stringify(query))}`, uid)).body, 4);
      assert.equal((await request("/entities/Ride/aggregate", uid, "POST", { query, sum: ["distance_mi"] })).body.rows[0].sum_distance_mi, 4);
      assert.equal((await request(`/crossed/${id}`, uid)).status, 404);
      assert.equal((await request(`/media/${photo}`)).status, 404);
      assert.equal((await request(`/entities/Ride/${id}`, uid, "PATCH", { is_deleted: false })).status, 404);
      assert.equal((await request("/entities/RideComment", uid, "POST", { ride_id: id, body: "Hidden" })).status, 404);
    });
    await t.test("deleting an uncounted ride never modifies earned bonus or usage", async () => {
      const uid = await owner(); await five(uid);
      await pool.query("UPDATE redline_users SET bonus_rides_this_month=2,bonus_rides_last_reset_month=$2 WHERE id=$1", [uid, month]);
      const id = await seed(uid, 0.3, { counts_toward_limit: false });
      await request(`/entities/Ride/${id}`, uid, "DELETE");
      const u = await usage(uid);
      assert.equal(u.used, 5); assert.equal(u.bonus, 2); assert.equal(u.allowed, 7);
    });
    await t.test("only future-expiring Pro is unlimited; null, expired and free are not", async () => {
      const uid = await owner(); await five(uid);
      for (const [status, expiry, isPro] of [
        ["pro", new Date(Date.now() + 86400000), true],
        ["pro", null, false], ["pro", new Date(Date.now() - 1), false],
        ["free", new Date(Date.now() + 86400000), false],
      ] as const) {
        await pool.query("UPDATE redline_users SET subscription_status=$2,pro_expires_at=$3 WHERE id=$1", [uid, status, expiry]);
        const u = await usage(uid);
        assert.equal(u.is_pro, isPro); assert.equal(u.can_start, isPro);
      }
      await pool.query("UPDATE redline_users SET subscription_status='pro' WHERE id=$1", [uid]);
      assert.equal((await request("/entities/Ride", uid, "POST", input())).status, 201);
      assert.equal((await usage(uid)).used, 6);
      assert.equal((await request("/rewards", uid, "POST", { idempotency_key: randomUUID(), simulation_completed: true })).status, 410);
    });
    await t.test("concurrent last-slot saves cannot exceed allowance; committed replay works at the limit", async () => {
      const uid = await owner(); await five(uid, 4);
      const payloads = [input(), input()];
      const results = await Promise.all(payloads.map(p => request("/entities/Ride", uid, "POST", p)));
      assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
      const index = results.findIndex(r => r.status === 201);
      const replay = await request("/entities/Ride", uid, "POST", payloads[index]);
      assert.equal(replay.status, 201); assert.equal(replay.body.id, results[index].body.id);
      assert.equal((await usage(uid)).used, 5);
      await request(`/entities/Ride/${replay.body.id}`, uid, "DELETE");
      assert.equal((await request("/entities/Ride", uid, "POST", payloads[index])).status, 409);
    });
    await t.test("one reward completion grants exactly one bonus under concurrent retries", async () => {
      const uid = await owner(); await five(uid);
      const reward = { idempotency_key: randomUUID(), simulation_completed: true, bonus_rides_this_month: 999 };
      assert.equal((await request("/rewards", uid, "POST", reward)).status, 410);
      const proof = fixtureQuery(await fixtureIntent(uid));
      const results = await Promise.all([processAdMobCallback(proof, fixtureKeys), processAdMobCallback(proof, fixtureKeys)]);
      assert.equal(results.filter(r => r.granted).length, 1);
      const u = await usage(uid);
      assert.equal(u.bonus, 1); assert.equal(u.allowed, 6); assert.equal(u.can_start, true);
      assert.equal((await request("/rewards", uid, "POST", { ...reward, simulation_completed: false })).status, 410);
    });
    await t.test("a quota-blocked recording can retry the same key after a bonus without duplication", async () => {
      const uid = await owner(); await five(uid);
      const p = input();
      assert.equal((await request("/entities/Ride", uid, "POST", p)).status, 409);
      await earnFixtureReward(uid);
      const a = await request("/entities/Ride", uid, "POST", p), b = await request("/entities/Ride", uid, "POST", p);
      assert.equal(a.status, 201); assert.equal(b.body.id, a.body.id);
      assert.equal((await usage(uid)).used, 6);
    });
    await t.test("month changes reset bonus only, half-open UTC counts and old rewards cannot replay", async () => {
      assert.equal(utcMonth(new Date("2027-01-01T00:00:00.000Z")).month, "2027-01");
      assert.equal(utcMonth(new Date("2026-12-31T23:59:59.999Z")).month, "2026-12");
      const uid = await owner();
      const at = new Date("2030-02-01T00:00:00.000Z");
      await seed(uid, 1, { created_date: "2030-01-31T23:59:59.999Z" });
      await seed(uid, 1, { created_date: at });
      await seed(uid, 1, { created_date: "2030-03-01T00:00:00.000Z" });
      await pool.query("UPDATE redline_users SET bonus_rides_this_month=3,bonus_rides_last_reset_month='2030-01' WHERE id=$1", [uid]);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const u = await readUsage(client, uid, at);
        assert.equal(u.month, "2030-02"); assert.equal(u.used, 1); assert.equal(u.bonus, 0); assert.equal(u.allowed, 5);
        await client.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=$2 WHERE id=$1", [uid, at]);
        assert.equal((await readUsage(client, uid, at)).is_pro, false);
        await client.query("UPDATE redline_users SET pro_expires_at=$2 WHERE id=$1", [uid, new Date(at.getTime() + 1)]);
        assert.equal((await readUsage(client, uid, at)).is_pro, true);
        await client.query("COMMIT");
      } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
      const key = randomUUID();
      await pool.query("UPDATE redline_users SET subscription_status='free' WHERE id=$1", [uid]);
      await pool.query("INSERT INTO ride_reward_completions(user_id,idempotency_key,completed_month) VALUES($1,$2,'2001-01')", [uid, key]);
      const replay = await request("/rewards", uid, "POST", { idempotency_key: key, simulation_completed: true });
      assert.equal(replay.status, 410); assert.equal((await usage(uid)).bonus, 0);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rides WHERE created_by_id=$1", [uid])).rows[0].n, 3);
    });
    await t.test("normal mutations cannot grant Pro, bonuses, deletion flags or a free qualifying edit", async () => {
      const uid = await owner(); await five(uid);
      const rider = (await pool.query("SELECT id FROM riders WHERE created_by_id=$1", [uid])).rows[0];
      await request(`/entities/Rider/${rider.id}`, uid, "PATCH", { subscription_status: "pro", bonus_rides_this_month: 99, pro_expires_at: "2099-01-01" });
      assert.equal((await usage(uid)).is_pro, false); assert.equal((await usage(uid)).bonus, 0);
      assert.equal((await request(`/entities/User/${uid}`, uid, "PATCH", { subscription_status: "pro" })).status, 404);
      const short = await request("/entities/Ride", uid, "POST", input({ distance_mi: .3, counts_toward_limit: true, is_deleted: true }));
      assert.equal(short.status, 201); assert.equal(short.body.counts_toward_limit, false); assert.equal(short.body.is_deleted, false);
      const edit = await request(`/entities/Ride/${short.body.id}`, uid, "PATCH", { distance_mi: 1, counts_toward_limit: false });
      assert.equal(edit.status, 409);
      assert.equal((await request(`/entities/Ride/${short.body.id}`, uid)).body.distance_mi, .3);
    });
  } finally {
    await pool.query("DELETE FROM rewarded_ad_receipts WHERE intent_id IN (SELECT id FROM rewarded_ad_intents WHERE user_id=ANY($1::text[]))", [owners]);
    await pool.query("DELETE FROM motorcycles WHERE created_by_id=ANY($1::text[])", [owners]);
    await pool.query("DELETE FROM discovery_jobs WHERE user_id=ANY($1::text[])", [owners]);
    for (const table of ["ride_comments", "ride_kudos", "rides", "riders", "redline_media"]) await pool.query(`DELETE FROM ${table} WHERE created_by_id=ANY($1::text[])`, [owners]);
    await pool.query("DELETE FROM ride_reward_completions WHERE user_id=ANY($1::text[])", [owners]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [owners]);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    const after = (await pool.query("SELECT id,is_deleted,counts_toward_limit,visibility,distance_mi FROM rides WHERE id=ANY($1::text[]) ORDER BY id", [original.map(r => r.id)])).rows;
    assert.deepEqual(after, original, "Pre-existing rides must remain unchanged");
    await pool.end();
  }
});
