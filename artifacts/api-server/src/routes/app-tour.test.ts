import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";
import { provisionAppUser } from "../lib/redline-identity";

test("general app tour is durable, account-scoped, independent of privacy and opt-in only for new users", async t => {
  const ids = ["new", "legacy", "other"].map(x => `tour-fixture-${x}-${randomUUID()}`);
  const [fresh, legacy, other] = ids;
  const before = (await pool.query("SELECT id,app_tour_status FROM redline_users ORDER BY id")).rows;
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: req.header("x-fixture") || null, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true }),
      log: { error() {} },
    }); next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  async function request(actor: string | null, data?: unknown) {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline/app-tour`, {
      method: data ? "PATCH" : "GET", headers: { ...(actor ? { "x-fixture": actor } : {}), "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    return { status: response.status, body: await response.json() as { owner_id: string; status: string; version: number } };
  }
  try {
    await pool.query("INSERT INTO redline_users(id,email) SELECT x,x||'@example.invalid' FROM unnest($1::text[]) x", [[legacy, other]]);
    await provisionAppUser(fresh, fresh + "@example.invalid", "Tour fixture");
    await t.test("new provisioning is pending; pre-existing empty accounts are not offered", async () => {
      assert.equal((await request(fresh)).body.status, "pending");
      assert.equal((await request(legacy)).body.status, "not_offered");
      await provisionAppUser(legacy, "ignored@example.invalid", "Not a new account");
      assert.equal((await request(legacy)).body.status, "not_offered");
    });
    await t.test("guests cannot read or update tour state", async () => {
      assert.equal((await request(null)).status, 401);
      assert.equal((await request(null, { owner_id: fresh, status: "completed" })).status, 401);
    });
    await t.test("late old-account writes cannot change the newly active account", async () => {
      assert.equal((await request(other, { owner_id: fresh, status: "completed" })).status, 409);
      assert.equal((await request(fresh)).body.status, "pending");
      assert.equal((await request(other)).body.status, "not_offered");
    });
    await t.test("clients cannot mark a legacy account eligible", async () => {
      assert.equal((await request(legacy, { owner_id: legacy, status: "pending" })).status, 400);
      assert.equal((await request(legacy)).body.status, "not_offered");
    });
    await t.test("Skip persists across requests and repeated provisioning does not reset it", async () => {
      assert.equal((await request(fresh, { owner_id: fresh, status: "skipped" })).body.status, "skipped");
      await provisionAppUser(fresh, "ignored@example.invalid", "Existing");
      assert.equal((await request(fresh)).body.status, "skipped");
      assert.equal((await pool.query("SELECT app_tour_status FROM redline_users WHERE id=$1", [fresh])).rows[0].app_tour_status, "skipped");
    });
    await t.test("replay may complete; a late skip from another device never downgrades completion", async () => {
      assert.equal((await request(fresh, { owner_id: fresh, status: "completed" })).body.status, "completed");
      assert.equal((await request(fresh, { owner_id: fresh, status: "skipped" })).body.status, "completed");
      assert.equal((await request(legacy, { owner_id: legacy, status: "completed" })).body.status, "completed");
    });
    await t.test("tour calls create no ride, bike, event, profile, or privacy consent", async () => {
      for (const table of ["rides", "motorcycles", "events", "riders"]) {
        assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE created_by_id=ANY($1::text[])`, [ids])).rows[0].n, 0);
      }
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM privacy_settings WHERE owner_id=ANY($1::text[])", [ids])).rows[0].n, 0);
    });
  } finally {
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [ids]);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    assert.deepEqual((await pool.query("SELECT id,app_tour_status FROM redline_users WHERE id=ANY($1::text[]) ORDER BY id", [before.map(r => r.id)])).rows, before);
    await pool.end();
  }
});
