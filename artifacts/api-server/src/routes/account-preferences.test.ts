import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import router from "./redline";
import { GetAccountPreferencesResponse } from "@workspace/api-zod";
import { notify } from "../lib/social/store";

test("language preferences follow accounts without touching rides or entitlements", async () => {
  const people = [randomUUID(), randomUUID()].map(x => `locale-fixture-${x}`);
  const before = (await pool.query("SELECT id,language,units,subscription_status,pro_expires_at FROM redline_users ORDER BY id")).rows;
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture") || null, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true }), log: { error() {} } }); next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  async function request(actor: string | null, data?: unknown, locale?: string) {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline/preferences`, {
      method: data ? "PATCH" : "GET", headers: { ...(actor ? { "x-fixture": actor } : {}), ...(locale ? { "Accept-Language": locale } : {}), "Content-Type": "application/json" }, body: data ? JSON.stringify(data) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }
  try {
    await pool.query("INSERT INTO redline_users(id,email) SELECT x,x||'@example.invalid' FROM unnest($1::text[]) x", [people]);
    assert.equal((await request(null)).status, 401);
    assert.equal(GetAccountPreferencesResponse.parse((await request(people[0])).body).language, "auto");
    assert.equal((await request(people[0], { owner_id: people[0], language: "ar", units: "metric" })).status, 200);
    assert.deepEqual((await request(people[0])).body, { owner_id: people[0], language: "ar", units: "metric" });
    assert.equal(GetAccountPreferencesResponse.parse((await request(people[1])).body).language, "auto");
    await notify(pool, people[0]!, people[1]!, "follow", "@{handle} followed you.", people[1]!, `locale:${people[0]}`, { handle: "TestRider" });
    const arabic = (await pool.query("SELECT message FROM social_notifications WHERE owner_id=$1", [people[0]])).rows[0].message;
    assert.ok(arabic.includes("@TestRider")); assert.match(arabic, /[\u0600-\u06ff]/); assert.ok(!arabic.includes("followed you"));
    await request(people[1], undefined, "es-MX");
    await notify(pool, people[1]!, people[0]!, "follow", "@{handle} followed you.", people[0]!, `locale:${people[1]}`, { handle: "TestRider" });
    const spanish = (await pool.query("SELECT message FROM social_notifications WHERE owner_id=$1", [people[1]])).rows[0].message;
    assert.ok(spanish.includes("@TestRider")); assert.ok(!spanish.includes("followed you"));
    assert.equal((await request(people[1], { owner_id: people[0], language: "fr", units: "imperial" })).status, 409);
    assert.equal((await request(people[0], { owner_id: people[0], language: "xx", units: "metric" })).status, 400);
    assert.equal((await request(people[0], { owner_id: people[0], language: "zh-Hant", units: "metric", subscription_status: "pro" })).status, 200);
    assert.equal((await pool.query("SELECT subscription_status FROM redline_users WHERE id=$1", [people[0]])).rows[0].subscription_status, "free");
  } finally {
    await pool.query("DELETE FROM social_notifications WHERE owner_id=ANY($1::text[])", [people]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [people]);
    assert.deepEqual((await pool.query("SELECT id,language,units,subscription_status,pro_expires_at FROM redline_users ORDER BY id")).rows, before);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
  }
});
