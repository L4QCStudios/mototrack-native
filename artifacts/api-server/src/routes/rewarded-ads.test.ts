import assert from "node:assert/strict";
import { randomBytes, randomUUID, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import { GetRewardedAdsConfigResponse } from "@workspace/api-zod";
import rewardsRouter from "./rewarded-ads";
import { cancelRewardIntent, issueRewardIntent, processAdMobCallback } from "../lib/rewarded-ads/store";
import { GoogleRewardKeys, verifyAdMobQuery } from "../lib/rewarded-ads/verify";
import { readUsage } from "../lib/ride-allowance";
import { fixtureIntent, fixtureQuery, fixtureKeys, fixturePem } from "../testing/admob";

test("rewarded ads stay off while prepared signed rewards are safe", async t => {
  assert.notEqual(process.env.NODE_ENV, "production", "Fixture tests must not run in production");
  const owners: string[] = [], receiptIds: string[] = [];
  const owner = async () => {
    const id = "reward-fixture-" + randomUUID(); owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email) VALUES($1,$2)", [id, id + "@example.invalid"]);
    return id;
  };
  const bonus = async (id: string) => (await pool.query("SELECT bonus_rides_this_month FROM redline_users WHERE id=$1", [id])).rows[0].bonus_rides_this_month;
  const proof = (intent: Record<string, any>, changes: Record<string, string> = {}) => {
    const transaction_id = changes.transaction_id ?? randomBytes(16).toString("hex"); receiptIds.push(transaction_id);
    return fixtureQuery(intent, { transaction_id, ...changes });
  };
  const app = express(); app.use(express.json()); app.use("/rewards", rewardsRouter);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/rewards`;
  try {
    await t.test("production and preview reject every simulated completion and provider callback", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), query = proof(intent);
      const before = process.env.NODE_ENV;
      try {
        for (const env of ["production", "development", "test"]) {
          process.env.NODE_ENV = env;
          const config = GetRewardedAdsConfigResponse.parse(await (await fetch(base + "/config")).json());
          assert.equal(config.available, false);
          for (const simulation_completed of [true, false]) {
            const response = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json", "x-enable-ads": "true" },
              body: JSON.stringify({ user_id: uid, simulation_completed, verified: true, idempotency_key: randomUUID(), transaction_id: "forged", enabled: true }) });
            assert.equal(response.status, 410);
          }
          assert.equal((await fetch(base + "/admob/ssv?" + query)).status, 503);
        }
      } finally { process.env.NODE_ENV = before; }
      assert.equal(await bonus(uid), 0);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rewarded_ad_inbox WHERE intent_id=$1", [intent.id])).rows[0].n, 0);
    });
    await t.test("verified concurrent duplicate deliveries grant once, including uncertain-response retry", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), query = proof(intent);
      const results = await Promise.all(Array.from({ length: 8 }, () => processAdMobCallback(query, fixtureKeys)));
      assert.equal(results.filter(r => r.granted).length, 1);
      assert.equal(await bonus(uid), 1);
      assert.equal((await processAdMobCallback(query, fixtureKeys)).granted, false);
      assert.equal((await processAdMobCallback(proof(intent), fixtureKeys)).granted, false, "New transaction cannot reuse a completed intent");
      assert.equal(await bonus(uid), 1);
    });
    await t.test("tampered, unsigned, duplicated, wrong-key and wrong-amount proofs cannot grant", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), query = proof(intent);
      const otherKey = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey;
      for (const raw of [query.replace("reward_amount=1", "reward_amount=9"),
        query.split("&signature=")[0], query.replace("&signature=", "&reward_amount=1&signature="),
        query + "&user_id=" + intent.subject, proof(intent, { reward_amount: "99" }),
        proof(intent, { reward_item: "cash" }), proof(intent, { timestamp: String(Date.now() + 120000) })]) {
        await assert.rejects(processAdMobCallback(raw, fixtureKeys), { status: 400 });
      }
      await assert.rejects(processAdMobCallback(query, { get: async () => otherKey }), { status: 400 });
      assert.equal(await bonus(uid), 0);
    });
    await t.test("proof binds the original account, nonce and unit, not the current phone account", async () => {
      const a = await owner(), b = await owner(), intentA = await fixtureIntent(a), intentB = await fixtureIntent(b);
      await assert.rejects(cancelRewardIntent(b, intentA.id), { status: 404 });
      await assert.rejects(processAdMobCallback(proof(intentA, { user_id: intentB.subject }), fixtureKeys), { status: 400 });
      await assert.rejects(processAdMobCallback(proof(intentA, { ad_unit: "9999999999" }), fixtureKeys), { status: 400 });
      await processAdMobCallback(proof(intentA), fixtureKeys);
      assert.equal(await bonus(a), 1); assert.equal(await bonus(b), 0);
    });
    await t.test("one provider transaction cannot reward two accounts even with concurrent valid proofs", async () => {
      const a = await owner(), b = await owner(), ia = await fixtureIntent(a), ib = await fixtureIntent(b);
      const transaction_id = randomBytes(16).toString("hex");
      const results = await Promise.allSettled([
        processAdMobCallback(proof(ia, { transaction_id }), fixtureKeys),
        processAdMobCallback(proof(ib, { transaction_id }), fixtureKeys),
      ]);
      assert.equal(results.filter(r => r.status === "fulfilled" && r.value.granted).length, 1);
      assert.equal(results.filter(r => r.status === "rejected" && r.reason.status === 409).length, 1);
      assert.equal(await bonus(a) + await bonus(b), 1);
    });
    await t.test("cancelled and failed presentations never award a credit", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      await cancelRewardIntent(uid, intent.id);
      await cancelRewardIntent(uid, intent.id);
      const result = await processAdMobCallback(proof(intent), fixtureKeys);
      assert.equal(result.granted, false); assert.equal(result.outcome, "cancelled"); assert.equal(await bonus(uid), 0);
      await fixtureIntent(uid); // A failed load with no provider proof grants nothing.
      assert.equal(await bonus(uid), 0);
    });
    await t.test("Pro prevents ad requests and stops a pending free-user reward from adding credits", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      await pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=now()+interval '2 days' WHERE id=$1", [uid]);
      await assert.rejects(fixtureIntent(uid), { status: 409 });
      const result = await processAdMobCallback(proof(intent), fixtureKeys);
      assert.equal(result.granted, false); assert.equal(result.outcome, "pro"); assert.equal(await bonus(uid), 0);
      assert.equal(result.usage.is_pro, true);
    });
    await t.test("expired presentation timestamps and previous-month intents cannot fund a new month", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid);
      await pool.query("UPDATE rewarded_ad_intents SET expires_at=now()-interval '1 minute' WHERE id=$1", [intent.id]);
      await assert.rejects(processAdMobCallback(proof(intent), fixtureKeys), { status: 400 });
      await pool.query("UPDATE rewarded_ad_intents SET month='2001-01',expires_at=now()+interval '1 hour' WHERE id=$1", [intent.id]);
      const result = await processAdMobCallback(proof(intent), fixtureKeys);
      assert.equal(result.granted, false); assert.equal(result.outcome, "expired"); assert.equal(await bonus(uid), 0);
    });
    await t.test("old verified transactions never grant again after a UTC bonus reset", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), query = proof(intent);
      await processAdMobCallback(query, fixtureKeys);
      await pool.query("UPDATE redline_users SET bonus_rides_last_reset_month='2001-01' WHERE id=$1", [uid]);
      const result = await processAdMobCallback(query, fixtureKeys);
      assert.equal(result.granted, false); assert.equal(result.usage.bonus, 0);
    });
    await t.test("provider key outages fail closed, then a valid retry grants exactly once", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), query = proof(intent);
      const unavailable = new GoogleRewardKeys(async () => new Response("unavailable", { status: 503 }));
      await assert.rejects(processAdMobCallback(query, unavailable), { status: 503 });
      assert.equal(await bonus(uid), 0);
      assert.equal((await processAdMobCallback(query, fixtureKeys)).granted, true);
      assert.equal((await processAdMobCallback(query, fixtureKeys)).granted, false);
    });
    await t.test("Google keys cache, refresh on rotation, and expire without stale fallback", async () => {
      let now = Date.now(), calls = 0, fail = false, rotated = false;
      const keys = new GoogleRewardKeys(async () => {
        calls++;
        if (fail) return new Response("outage", { status: 503 });
        return Response.json({ keys: [{ keyId: 1234, pem: fixturePem }, ...(rotated ? [{ keyId: 5678, pem: fixturePem }] : [])] });
      }, () => now);
      await keys.get("1234"); await keys.get("1234"); assert.equal(calls, 1);
      now += 31_000; rotated = true;
      await keys.get("5678"); assert.equal(calls, 2);
      now += 31_000;
      await assert.rejects(keys.get("9999"), { status: 400 }); assert.equal(calls, 3);
      now += 31_000; fail = true;
      await keys.get("1234"); assert.equal(calls, 3, "Unexpired known keys survive an outage");
      now += 25 * 60 * 60_000;
      await assert.rejects(keys.get("1234"), { status: 503 });
    });
    await t.test("server-issued intents are retry-safe, require consent and limit pending presentations", async () => {
      const uid = await owner(), key = randomUUID();
      await assert.rejects(issueRewardIntent(uid, key, "1234567890", false), { status: 400 });
      const a = await issueRewardIntent(uid, key, "1234567890", true), b = await issueRewardIntent(uid, key, "1234567890", true);
      assert.equal(a.id, b.id); assert.notEqual(a.subject, uid);
      await assert.rejects(fixtureIntent(uid), { status: 409 });
      assert.equal(await bonus(uid), 0);
    });
    await t.test("deleted account data is detached while the transaction remains deduplicated", async () => {
      const uid = await owner(), intent = await fixtureIntent(uid), query = proof(intent);
      await processAdMobCallback(query, fixtureKeys);
      const txn = new URLSearchParams(query).get("transaction_id");
      await pool.query("DELETE FROM redline_users WHERE id=$1", [uid]);
      const receipt = (await pool.query("SELECT intent_id FROM rewarded_ad_receipts WHERE provider='admob' AND transaction_id=$1", [txn])).rows[0];
      assert.equal(receipt.intent_id, null);
      await assert.rejects(processAdMobCallback(query, fixtureKeys), { status: 404 });
    });
    await t.test("the unchanged free allowance is five qualifying rides per UTC month", async () => {
      const uid = await owner(), c = await pool.connect();
      try {
        await c.query("BEGIN"); const u = await readUsage(c, uid); await c.query("COMMIT");
        assert.equal(u.allowed, 5); assert.equal(u.timezone, "UTC"); assert.equal(u.bonus, 0);
      } finally { c.release(); }
    });
  } finally {
    await pool.query("DELETE FROM rewarded_ad_receipts WHERE transaction_id=ANY($1::text[])", [receiptIds]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [owners]);
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
  }
});
