import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { pool } from "@workspace/db";
import { fixtureIntent, fixtureKeys, fixturePem, fixtureQuery, fixtureSignedQuery } from "../testing/admob";
import { intakeRewardCallback, recoverRewardCallbacks, rewardRecoveryHealth, RECOVERY_LIMITS } from "../lib/rewarded-ads/recovery";
import { GoogleRewardKeys } from "../lib/rewarded-ads/verify";
import { randomUUID } from "node:crypto";
import { removeAccount } from "../lib/social/actions";
import { inTransaction, userHash } from "../lib/social/store";

test("durable reward recovery stays bounded and never substitutes intake for verification", async t => {
  assert.equal(process.env.NODE_ENV, "test");
  const owners: string[] = [], transactions: string[] = [];
  const baseline = (await pool.query("SELECT * FROM rewarded_ad_recovery_metrics WHERE id='admob'")).rows[0];
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM rewarded_ad_inbox")).rows[0].n, 0, "Do not run fixture drains against a nonempty live inbox");
  const owner = async () => {
    const id = "recovery-fixture-" + randomUUID(); owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email) VALUES($1,$2)", [id, id + "@example.invalid"]);
    return id;
  };
  const query = (intent: Record<string, any>, changes: Record<string, string> = {}) => {
    const raw = fixtureQuery(intent, changes); transactions.push(new URLSearchParams(raw).get("transaction_id")!);
    return raw;
  };
  const bonus = async (id: string) => (await pool.query("SELECT bonus_rides_this_month FROM redline_users WHERE id=$1", [id])).rows[0]?.bonus_rides_this_month;
  const due = async () => { await pool.query("UPDATE rewarded_ad_inbox SET next_attempt_at=now()-interval '1 second',lease_until=now()-interval '1 second' WHERE intent_id IN(SELECT id FROM rewarded_ad_intents WHERE user_id=ANY($1))", [owners]); };
  const count = async () => (await pool.query("SELECT count(*)::int AS n FROM rewarded_ad_inbox")).rows[0].n;
  const child = (mode: string, raw = "") => {
    const root = process.env.MOTOTRACK_TEST_ROOT ?? resolve(process.cwd(), "..");
    const path = resolve(root, "artifacts/api-server/src/testing/reward-recovery-child.ts");
    const loader = createRequire(resolve(root, "scripts/package.json")).resolve("tsx");
    const result = spawnSync(process.execPath, ["--import", loader, path], {
      input: JSON.stringify({ mode, raw, pem: fixturePem }), encoding: "utf8", timeout: 20_000,
      env: { ...process.env, NODE_ENV: "test" }, maxBuffer: 4096,
    });
    assert(!result.error, "Isolated worker did not complete");
    assert(!result.stdout.includes(raw) || !raw, "Raw callback must not be printed");
    return result;
  };
  try {
    await t.test("intake preserves exact signed bytes and commits no credit; fresh processes recover after a post-grant crash", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      // Percent-encoded signed values must not be normalized by the queue.
      const original = query(intent);
      const raw = fixtureSignedQuery(original.split("&signature=")[0].replace("reward_amount=1", "reward_amount=%31"));
      assert.equal(child("intake", raw).status, 0);
      const stored = (await pool.query("SELECT raw_query FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id])).rows[0];
      assert.equal(stored.raw_query, raw); assert.equal(await bonus(uid), 0);
      assert.equal(child("crash-after-grant", raw).status, 73);
      assert.equal(await bonus(uid), 1); assert.equal(await count(), 1);
      assert.equal(child("recover").status, 0);
      assert.equal(await count(), 0); assert.equal(await bonus(uid), 1);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rewarded_ad_receipts WHERE intent_id=$1", [intent.id])).rows[0].n, 1);
    });
    await t.test("a six-hour provider outage survives repeated failure and then grants once", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), earned = Date.now() - 6 * 60 * 60_000;
      await pool.query("UPDATE rewarded_ad_intents SET created_date=$2,expires_at=$3 WHERE id=$1",
        [intent.id, new Date(earned - 60_000), new Date(earned + 20 * 60_000)]);
      const raw = query(intent, { timestamp: String(earned) });
      assert.equal((await intakeRewardCallback(raw)).accepted, true);
      await pool.query("UPDATE rewarded_ad_inbox SET created_at=$2 WHERE intent_id=$1", [intent.id, new Date(earned)]);
      const outage = new GoogleRewardKeys(async () => new Response("offline", { status: 503 }));
      assert.equal((await recoverRewardCallbacks({ keys: outage })).retried, 1);
      assert.equal(await bonus(uid), 0); assert.equal(await count(), 1);
      assert.equal((await recoverRewardCallbacks({ keys: outage })).retried, 0, "Backoff must survive a new worker run");
      const health = await rewardRecoveryHealth();
      assert.equal(health.alerts.verification_delayed, true); assert.equal(health.alerts.verification_unavailable, true);
      await due();
      assert.equal((await recoverRewardCallbacks({ keys: fixtureKeys })).completed, 1);
      assert.equal(await bonus(uid), 1); assert.equal(await count(), 0);
    });
    await t.test("unknown signing keys stay retryable through rotation, but forged known-key signatures are discarded", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), raw = query(intent);
      assert.equal((await intakeRewardCallback(raw)).accepted, true);
      const otherPem = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ format: "pem", type: "spki" }).toString();
      const unrotated = new GoogleRewardKeys(async () => Response.json({ keys: [{ keyId: 5678, pem: otherPem }] }));
      assert.equal((await recoverRewardCallbacks({ keys: unrotated })).retried, 1);
      await due();
      const rotated = new GoogleRewardKeys(async () => Response.json({ keys: [{ keyId: 1234, pem: fixturePem }] }));
      assert.equal((await recoverRewardCallbacks({ keys: rotated })).completed, 1);
      assert.equal(await bonus(uid), 1);
      const badOwner = await owner(), badIntent = await fixtureIntent(badOwner), bad = query(badIntent);
      await intakeRewardCallback(bad);
      const wrong = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey;
      assert.equal((await recoverRewardCallbacks({ keys: { get: async () => wrong } })).rejected, 1);
      assert.equal(await bonus(badOwner), 0); assert.equal(await count(), 0);
    });
    await t.test("expired leases recover and concurrent workers plus duplicate delivery grant at most once", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), raw = query(intent);
      await intakeRewardCallback(raw);
      const originalTimes = (await pool.query("SELECT created_at,expires_at,next_attempt_at FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id])).rows[0];
      assert.deepEqual(await intakeRewardCallback(raw), { accepted: true, duplicate: true });
      assert.deepEqual((await pool.query("SELECT created_at,expires_at,next_attempt_at FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id])).rows[0], originalTimes);
      await pool.query("UPDATE rewarded_ad_inbox SET lease_token='abandoned',lease_until=now()+interval '1 minute' WHERE intent_id=$1", [intent.id]);
      assert.equal((await recoverRewardCallbacks({ keys: fixtureKeys })).completed, 0);
      await due();
      const results = await Promise.all([recoverRewardCallbacks({ keys: fixtureKeys }), recoverRewardCallbacks({ keys: fixtureKeys })]);
      assert.equal(results.reduce((n, r) => n + r.completed, 0), 1);
      assert.equal(await bonus(uid), 1); assert.equal(await count(), 0);
    });
    await t.test("old-month rewards, cancelled intents and Pro never gain an extra ride during recovery", async () => {
      for (const kind of ["old", "cancelled", "pro"]) {
        const uid = await owner(), intent = await fixtureIntent(uid);
        await intakeRewardCallback(query(intent));
        if (kind === "old") await pool.query("UPDATE rewarded_ad_intents SET month='2001-01' WHERE id=$1", [intent.id]);
        if (kind === "cancelled") await pool.query("UPDATE rewarded_ad_intents SET status='cancelled' WHERE id=$1", [intent.id]);
        if (kind === "pro") await pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=now()+interval '1 day' WHERE id=$1", [uid]);
        assert.equal((await recoverRewardCallbacks({ keys: fixtureKeys })).completed, 1);
        assert.equal(await bonus(uid), 0);
      }
    });
    await t.test("retention and retry ceilings delete raw data rather than leaving a permanent dead-letter store", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), raw = query(intent);
      await intakeRewardCallback(raw);
      await pool.query("UPDATE rewarded_ad_inbox SET expires_at=now()-interval '1 second' WHERE intent_id=$1", [intent.id]);
      let calls = 0;
      await recoverRewardCallbacks({ keys: { get: async () => { calls++; return fixtureKeys.get(""); } } });
      assert.equal(calls, 0); assert.equal(await count(), 0); assert.equal(await bonus(uid), 0);
      await intakeRewardCallback(raw);
      await pool.query("UPDATE rewarded_ad_inbox SET attempts=$2 WHERE intent_id=$1", [intent.id, RECOVERY_LIMITS.maxAttempts - 1]);
      assert.equal((await recoverRewardCallbacks({ keys: { get: async () => { throw new Error("offline"); } } })).rejected, 1);
      assert.equal(await count(), 0);
      await intakeRewardCallback(raw);
      await pool.query("UPDATE rewarded_ad_inbox SET attempts=$2,lease_until=now()-interval '1 second',lease_token='crashed-at-limit' WHERE intent_id=$1", [intent.id, RECOVERY_LIMITS.maxAttempts]);
      await recoverRewardCallbacks({ keys: { get: async () => { calls++; return fixtureKeys.get(""); } } });
      assert.equal(calls, 0, "A crash on the last attempt must not create an extra verification attempt");
      assert.equal(await count(), 0); assert.equal(await bonus(uid), 0);
    });
    await t.test("malicious input cannot grow unbounded rows, request rate, bytes or provider work", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      for (const bad of ["x".repeat(8193), "signature=fake", query(intent).replace("reward_amount=1", "reward_amount=9")])
        await assert.rejects(intakeRewardCallback(bad), { status: 400 });
      assert.deepEqual(await intakeRewardCallback(query(intent, { user_id: "x".repeat(32) })), { accepted: false, reason: "ineligible" });
      assert.equal(await count(), 0);
      const attempts = await Promise.all(Array.from({ length: 32 }, () => intakeRewardCallback(query(intent))));
      assert(attempts.filter(r => r.accepted).length <= RECOVERY_LIMITS.perIntent);
      assert(await count() <= RECOVERY_LIMITS.perIntent);
      await pool.query("UPDATE rewarded_ad_intents SET callback_window_count=6,callback_window_at=now() WHERE id=$1", [intent.id]);
      assert.deepEqual(await intakeRewardCallback(query(intent)), { accepted: false, reason: "rate" });
      await pool.query("DELETE FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id]);
      await pool.query(`INSERT INTO rewarded_ad_inbox(digest,intent_id,raw_query,expires_at)
        SELECT lpad(n::text,64,'0'),$1,'x',now()+interval '1 hour' FROM generate_series(1,$2) n`, [intent.id, RECOVERY_LIMITS.rows]);
      const other = await fixtureIntent(await owner());
      assert.deepEqual(await intakeRewardCallback(query(other)), { accepted: false, reason: "capacity" });
      assert.equal(await count(), RECOVERY_LIMITS.rows);
      await assert.rejects(pool.query(`INSERT INTO rewarded_ad_inbox(digest,intent_id,raw_query,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`,
        [createHash("sha256").update("large fixture").digest("hex"), intent.id, "x".repeat(8193)]), { code: "23514" });
      await pool.query("DELETE FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id]);
      await pool.query("UPDATE rewarded_ad_recovery_metrics SET window_count=120,window_at=now() WHERE id='admob'");
      assert.deepEqual(await intakeRewardCallback(query(other)), { accepted: false, reason: "rate" });
      assert.equal(await count(), 0);
      await pool.query("UPDATE rewarded_ad_recovery_metrics SET window_count=0 WHERE id='admob'");
    });
    await t.test("deleting an account removes pending raw callbacks and cannot recreate it during recovery", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), raw = query(intent);
      await intakeRewardCallback(raw);
      await inTransaction(c => removeAccount(c, uid));
      assert.equal(await count(), 0); assert.equal(await bonus(uid), undefined);
      assert.deepEqual(await intakeRewardCallback(raw), { accepted: false, reason: "ineligible" });
      await recoverRewardCallbacks({ keys: fixtureKeys });
      assert.equal(await bonus(uid), undefined);
    });
    await t.test("deletion during provider I/O removes queued bytes and prevents a later verified grant", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      await intakeRewardCallback(query(intent));
      let release!: () => void, entered!: () => void;
      const waiting = new Promise<void>(resolve => { release = resolve; });
      const started = new Promise<void>(resolve => { entered = resolve; });
      const worker = recoverRewardCallbacks({ keys: { get: async () => { entered(); await waiting; return fixtureKeys.get(""); } } });
      try {
        await started;
        await inTransaction(c => removeAccount(c, uid));
      } finally { release(); await worker; }
      assert.equal(await count(), 0); assert.equal(await bonus(uid), undefined);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rewarded_ad_receipts WHERE intent_id=$1", [intent.id])).rows[0].n, 0);
    });
    await t.test("an abandoned worker cannot erase or postpone a replacement worker's lease", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      await intakeRewardCallback(query(intent));
      let release!: () => void, entered!: () => void;
      const waiting = new Promise<void>(resolve => { release = resolve; });
      const started = new Promise<void>(resolve => { entered = resolve; });
      const worker = recoverRewardCallbacks({ keys: { get: async () => { entered(); await waiting; throw new Error("offline"); } } });
      try {
        await started;
        await pool.query("UPDATE rewarded_ad_inbox SET lease_token='replacement',lease_until=now()+interval '1 minute' WHERE intent_id=$1", [intent.id]);
      } finally { release(); await worker; }
      const row = (await pool.query("SELECT lease_token FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id])).rows[0];
      assert.equal(row.lease_token, "replacement"); assert.equal(await bonus(uid), 0);
      await due(); await recoverRewardCallbacks({ keys: fixtureKeys });
      assert.equal(await bonus(uid), 1); assert.equal(await count(), 0);
    });
    await t.test("health reports only aggregates and flags a stopped worker with pending callbacks", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), raw = query(intent);
      await intakeRewardCallback(raw);
      await pool.query("UPDATE rewarded_ad_recovery_metrics SET last_run_at=now()-interval '10 minutes' WHERE id='admob'");
      const health = await rewardRecoveryHealth();
      assert.equal(health.alerts.worker_stale, true); assert.equal(health.ads_available, false);
      const text = JSON.stringify(health);
      for (const secret of [uid, intent.id, intent.subject, raw, "raw_query", "signature"]) assert(!text.includes(secret));
    });
  } finally {
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [owners]);
    await pool.query("DELETE FROM rewarded_ad_receipts WHERE transaction_id=ANY($1::text[])", [transactions]);
    for (const uid of owners) await pool.query("DELETE FROM deleted_accounts WHERE user_hash=$1", [userHash(uid)]);
    if (baseline) {
      const columns = Object.keys(baseline).filter(k => k !== "id");
      await pool.query(`UPDATE rewarded_ad_recovery_metrics SET ${columns.map((k, i) => `${k}=$${i + 1}`).join(",")} WHERE id='admob'`, columns.map(k => baseline[k]));
    } else await pool.query("DELETE FROM rewarded_ad_recovery_metrics WHERE id='admob'");
    await pool.end();
  }
});
