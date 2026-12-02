import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";
import { RIDE_TYPES } from "../lib/redline-models";

test("ride and event categories save, reload and aggregate without rewriting existing records", async t => {
  const owner = `category-fixture-${randomUUID()}`;
  const beforeRides = (await pool.query("SELECT id,ride_type FROM rides ORDER BY id")).rows;
  const beforeEvents = (await pool.query("SELECT id,ride_type FROM events ORDER BY id")).rows;
  const app = express();
  app.use(express.json());
  // Isolated router harness; production authentication is never overridden.
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: owner, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true }),
      log: { error() {} },
    });
    next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  type EntityFixture = { id: string; created_by_id: string; ride_type: string };
  async function request<T = { error?: string }>(path: string, method = "GET", data?: unknown) {
    const res = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method, headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
    return { status: res.status, body: (res.status === 204 ? null : await res.json()) as T };
  }
  try {
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Category fixture')", [owner, `${owner}@example.invalid`]);
    for (const category of RIDE_TYPES) {
      await t.test(category + ": both entities persist the exact label", async () => {
        for (const entity of ["Ride", "Event"]) {
          // A two-minute, sub-half-mile fixture is saved without consuming a
          // ride credit. Quota and discard rules are not bypassed or modified.
          const body = entity === "Ride"
            ? { title: owner, ride_date: "2027-06-01", ride_type: category, distance_mi: 0.1, duration_min: 2, visibility: "private" }
            : { title: owner, event_date: "2027-06-01", ride_type: category, timezone: "UTC", location_lat: 40.8, location_lng: -111.9 };
          const created = await request<EntityFixture>(`/entities/${entity}`, "POST", body);
          assert.equal(created.status, 201, JSON.stringify(created.body));
          assert.ok(created.body.id, "Fixture must really be saved, not discarded");
          assert.equal(created.body.ride_type, category);
          const edited = await request(`/entities/${entity}/${created.body.id}`, "PATCH", { title: owner + "-edited" });
          assert.equal(edited.status, 200, JSON.stringify(edited.body));
          const loaded = await request<EntityFixture>(`/entities/${entity}/${created.body.id}`);
          assert.equal(loaded.status, 200);
          assert.equal(loaded.body.ride_type, category);
        }
      });
    }
    await t.test("bootstrap and category totals retain all supported labels", async () => {
      const data = await request<{ collections: Record<string, EntityFixture[]> }>("/data");
      for (const entity of ["Ride", "Event"]) {
        const categories = data.body.collections[entity].filter((row: { created_by_id: string }) => row.created_by_id === owner)
          .map((row: { ride_type: string }) => row.ride_type).sort();
        assert.deepEqual(categories, [...RIDE_TYPES].sort());
      }
      const totals = await request<{ rows: { ride_type: string; count: number; sum_distance_mi: number }[] }>(
        "/entities/Ride/aggregate", "POST", { query: { created_by_id: owner }, groupBy: "ride_type", sum: ["distance_mi"] });
      assert.equal(totals.status, 200);
      assert.deepEqual(totals.body.rows.map(row => row.ride_type).sort(), [...RIDE_TYPES].sort());
      for (const row of totals.body.rows) {
        assert.equal(row.count, 1);
        assert.ok(Math.abs(row.sum_distance_mi - 0.1) < 0.000001);
      }
    });
    await t.test("unsupported category creates and updates fail with validation feedback", async () => {
      for (const entity of ["Ride", "Event"]) {
        const data = entity === "Ride" ? { title: owner, ride_date: "2027-06-01" } : { title: owner, event_date: "2027-06-01" };
        const invalid = await request(`/entities/${entity}`, "POST", { ...data, ride_type: "Unsupported fixture category" });
        assert.equal(invalid.status, 400);
        assert.equal(typeof invalid.body.error, "string");
        const id = (await pool.query(`SELECT id FROM ${entity === "Ride" ? "rides" : "events"} WHERE created_by_id=$1 LIMIT 1`, [owner])).rows[0].id;
        assert.equal((await request(`/entities/${entity}/${id}`, "PATCH", { ride_type: "Unsupported fixture category" })).status, 400);
      }
    });
  } finally {
    await pool.query("DELETE FROM discovery_jobs WHERE user_id=$1", [owner]);
    for (const table of ["events", "rides", "riders"]) await pool.query(`DELETE FROM ${table} WHERE created_by_id=$1`, [owner]);
    await pool.query("DELETE FROM redline_users WHERE id=$1", [owner]);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    assert.deepEqual((await pool.query("SELECT id,ride_type FROM rides WHERE id=ANY($1::text[]) ORDER BY id", [beforeRides.map(r => r.id)])).rows, beforeRides);
    assert.deepEqual((await pool.query("SELECT id,ride_type FROM events WHERE id=ANY($1::text[]) ORDER BY id", [beforeEvents.map(r => r.id)])).rows, beforeEvents);
    await pool.end();
  }
});
