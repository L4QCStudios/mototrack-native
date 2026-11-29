import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import express from "express";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { pool } from "@workspace/db";
import { GetBillingConfigurationResponse, SyncBillingSubscriptionResponse } from "@workspace/api-zod";
import billing from "./billing";
import { verifiedTestExpiry, persistVerifiedSubscription } from "../lib/revenuecat";
import { readUsage } from "../lib/ride-allowance";
import { unlockedBikeSql } from "../lib/garage-access";

test("verified RevenueCat Pro respects accounts, expiry, garage locks and production boundaries", async t => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const keys = ["NODE_ENV", "MOTOTRACK_BILLING_MODE", "REVENUECAT_PROJECT_ID", "REVENUECAT_ENTITLEMENT_ID", "EXPO_PUBLIC_REVENUECAT_TEST_API_KEY"] as const;
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.NODE_ENV = "development"; process.env.MOTOTRACK_BILLING_MODE = "test";
  process.env.REVENUECAT_PROJECT_ID = "billing-fixture-project";
  process.env.REVENUECAT_ENTITLEMENT_ID = "pro-fixture";
  process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY = "test_fixture_public_key";
  const owners: string[] = [];
  const now = Date.now(), end = now + 86400000;
  const valid = { gives_access: true, store: "test_store", environment: "sandbox", ends_at: end, entitlements: { items: [{ id: "pro-fixture" }], next_page: null } };
  const originalProxy = ReplitConnectors.prototype.proxy;
  const seen: string[] = [];
  const outage = new Set<string>();
  const free = new Set<string>();
  ReplitConnectors.prototype.proxy = async function (_name, path) {
    seen.push(path);
    const owner = owners.find(id => path.includes(encodeURIComponent(id)));
    if (owner && outage.has(owner)) return new Response("Unavailable", { status: 503 });
    return Response.json({ items: owner && free.has(owner) ? [] : [valid], next_page: null });
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture-owner") || null, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true }) });
    next();
  });
  app.use("/billing", billing);
  app.use((e: any, _req: any, res: any, _next: any) => res.status(e.status || 500).json({ error: e.message }));
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/billing`;
  const request = (path: string, owner?: string, account = owner, body?: unknown) => fetch(base + path, {
    method: path === "/sync" ? "POST" : "GET",
    headers: { ...(owner ? { "x-fixture-owner": owner } : {}), ...(account ? { "X-Billing-Account": account } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const createOwner = async () => {
    const id = `billing-${randomUUID()}`; owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Billing fixture')", [id, `${id}@example.invalid`]);
    return id;
  };
  const usage = async (id: string) => {
    const c = await pool.connect();
    try { await c.query("BEGIN"); const result = await readUsage(c, id); await c.query("COMMIT"); return result; }
    finally { c.release(); }
  };
  try {
    await t.test("only a currently accessible matching sandbox entitlement qualifies", () => {
      assert.equal(verifiedTestExpiry([valid], "pro-fixture", now)?.getTime(), end);
      for (const change of [{ gives_access: false }, { ends_at: now - 1 }, { ends_at: null }, { store: "app_store" }, { environment: "production" }, { entitlements: { items: [{ id: "other" }] } }])
        assert.equal(verifiedTestExpiry([{ ...valid, ...change }], "pro-fixture", now), null);
      // Cancellation without expiration keeps access, independent of renewal status.
      assert.ok(verifiedTestExpiry([{ ...valid, auto_renewal_status: "will_not_renew" } as typeof valid], "pro-fixture", now));
    });
    const a = await createOwner(), b = await createOwner();
    await t.test("signed-out requests and account mismatches cannot grant Pro", async () => {
      assert.equal((await request("/config")).status, 401);
      assert.equal((await request("/sync", a, b)).status, 409);
      assert.equal((await request("/sync", a, a, { user_id: b, is_pro: true })).status, 400);
      assert.equal((await usage(a)).is_pro, false);
      assert.equal((await usage(b)).is_pro, false);
    });
    await t.test("a verified purchase unlocks only its authenticated account", async () => {
      const response = await request("/sync", a);
      assert.equal(response.status, 200);
      const body = SyncBillingSubscriptionResponse.parse(await response.json());
      assert.equal(body.user_id, a); assert.equal(body.is_pro, true); assert.equal(body.can_start, true);
      assert.equal((await usage(b)).is_pro, false);
      assert.ok(seen.some(path => path.includes(`/customers/${a}/subscriptions?environment=sandbox`)));
    });
    await t.test("extra bikes relock on revocation without deleting them", async () => {
      for (let i = 0; i < 2; i++)
        await pool.query("INSERT INTO motorcycles(id,created_by_id,nickname,make,model,is_primary) VALUES($1,$2,'Billing bike','Test','Fixture',$3)", [randomUUID(), a, i === 0]);
      const accessible = async () => (await pool.query(`SELECT id FROM motorcycles WHERE created_by_id=$1 AND ${unlockedBikeSql()}`, [a])).rowCount;
      assert.equal(await accessible(), 2);
      await persistVerifiedSubscription(pool, a, null);
      assert.equal(await accessible(), 1);
      assert.equal((await pool.query("SELECT id FROM motorcycles WHERE created_by_id=$1", [a])).rowCount, 2);
      assert.equal((await usage(a)).is_pro, false);
      await persistVerifiedSubscription(pool, a, new Date(end));
      assert.equal(await accessible(), 2);
    });
    await t.test("restoring an account with no subscription does not grant Pro", async () => {
      free.add(b);
      const response = await request("/sync", b);
      assert.equal(response.status, 200); assert.equal(SyncBillingSubscriptionResponse.parse(await response.json()).is_pro, false);
      assert.equal((await pool.query("SELECT subscription_source FROM redline_users WHERE id=$1", [b])).rows[0].subscription_source, "none");
    });
    await t.test("provider failures never fabricate an entitlement", async () => {
      const id = await createOwner(); outage.add(id);
      assert.equal((await request("/sync", id)).status, 503);
      assert.equal((await usage(id)).is_pro, false);
    });
    await t.test("existing manually granted Pro is preserved", async () => {
      const id = await createOwner();
      await pool.query("UPDATE redline_users SET subscription_status='pro',subscription_source='none',pro_expires_at='2099-01-01' WHERE id=$1", [id]);
      await persistVerifiedSubscription(pool, id, null);
      await persistVerifiedSubscription(pool, id, new Date(end));
      assert.equal(new Date((await usage(id)).pro_expires_at!).toISOString(), "2099-01-01T00:00:00.000Z");
    });
    await t.test("production disables both Test Store configuration and test-granted access", async () => {
      process.env.NODE_ENV = "production";
      assert.equal((await usage(a)).is_pro, false);
      const cfg = GetBillingConfigurationResponse.parse(await (await request("/config", b)).json());
      assert.equal(cfg.mode, "disabled"); assert.equal(cfg.sdk_key, null);
      assert.equal((await request("/sync", b)).status, 503);
      const accessible = await pool.query(`SELECT id FROM motorcycles WHERE created_by_id=$1 AND ${unlockedBikeSql()}`, [a]);
      assert.equal(accessible.rowCount, 1);
    });
  } finally {
    ReplitConnectors.prototype.proxy = originalProxy;
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [owners]);
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
  }
});
