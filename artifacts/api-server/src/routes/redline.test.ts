import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";

test("ride audiences protect every HTTP read and linked media", async t => {
  const prefix = `privacy-test-${randomUUID()}`;
  const people = ["owner", "crew", "pending", "stranger"].map(kind => `${prefix}-${kind}`);
  const [owner, crew, pending, stranger] = people;
  const app = express();
  const failures: unknown[] = [];
  app.use(express.json());
  // Isolated router harness ONLY: production always uses clerkMiddleware.
  // No testing header or identity override exists in the real application.
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(
        () => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
        { [Symbol.for("@clerk/express.auth")]: true },
      ),
      log: { error(context: { err?: Error }) { failures.push(context.err?.message); } },
    });
    next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const request = async (path: string, viewer: string | null, method = "GET", data?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method, headers: {
        ...(viewer ? { "x-fixture-viewer": viewer } : {}),
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const body = res.status === 204 ? null
      : res.headers.get("content-type")?.includes("application/json") ? await res.json() : await res.text();
    return { status: res.status, body: body as any, headers: res.headers };
  };
  const original = await pool.query("SELECT id,visibility FROM rides");
  try {
    for (const id of people) {
      await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Privacy fixture')", [id, `${id}@example.invalid`]);
      await pool.query("INSERT INTO privacy_settings(owner_id,birth_date) VALUES($1,'1990-01-01')", [id]);
      await pool.query("INSERT INTO riders(id,created_by_id,display_name,friend_code) VALUES($1,$2,'Privacy fixture',$3)", [randomUUID(), id, prefix + id.slice(-7)]);
    }
    await pool.query("INSERT INTO friendships(id,created_by_id,requester_id,recipient_id,status) VALUES($1,$2,$2,$3,'accepted'),($4,$2,$2,$5,'pending')", [randomUUID(), owner, crew, randomUUID(), pending]);
    const photoIds = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of photoIds) {
      await pool.query("INSERT INTO redline_media(id,created_by_id,mime,base64) VALUES($1,$2,'image/png',$3)", [id, owner, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/h9sAAAAASUVORK5CYII="]);
    }
    const visibilities = ["public", "crew", "private"] as const;
    const rides: any[] = [];
    const timestamp = Date.now();
    for (const [i, visibility] of visibilities.entries()) {
      const created = await request("/entities/Ride", owner, "POST", {
        title: `${prefix}-${visibility}`, ride_date: "2026-11-26", visibility,
        distance_mi: 1, route_points: [{ lat: 40, lng: -105, t: timestamp }, { lat: 40.001, lng: -105, t: timestamp + 1000 }],
        photos: [`/api/redline/media/${photoIds[i]}`],
      });
      assert.equal(created.status, 201, JSON.stringify(failures));
      rides.push(created.body);
      assert.equal((await request("/entities/RideComment", owner, "POST", { ride_id: created.body.id, body: "Fixture comment" })).status, 201);
      assert.equal((await request("/entities/RideKudos", owner, "POST", { ride_id: created.body.id })).status, 201);
    }
    await t.test("legacy rides were retained with their public migration default", async () => {
      // Omitted visibility follows the legacy/migration default, unlike API creates.
      const legacyId = randomUUID();
      const legacy = await pool.query("INSERT INTO rides(id,created_by_id,title,ride_date) VALUES($1,$2,'Legacy fixture','2026-11-26') RETURNING visibility", [legacyId, owner]);
      assert.equal(legacy.rows[0].visibility, "public");
      await pool.query("DELETE FROM rides WHERE id=$1", [legacyId]);
    });
    await t.test("a known rider code resolves without publishing codes in bootstrap or lookup responses", async () => {
      const code = (await pool.query("SELECT friend_code FROM riders WHERE created_by_id=$1", [owner])).rows[0].friend_code;
      const bootstrap = await request("/data", crew);
      const profile = bootstrap.body.collections.Rider.find((r: any) => r.created_by_id === owner);
      assert.ok(profile);
      assert.equal(profile.friend_code, undefined);
      const exact = await request("/entities/Rider?query=" + encodeURIComponent(JSON.stringify({ friend_code: code })), stranger);
      assert.equal(exact.status, 200);
      assert.equal(exact.body.items.length, 1);
      assert.equal(exact.body.items[0].created_by_id, owner);
      assert.equal(exact.body.items[0].friend_code, undefined);
      const missing = await request("/entities/Rider?query=" + encodeURIComponent(JSON.stringify({ friend_code: prefix + "-unknown" })), stranger);
      assert.equal(missing.body.items.length, 0);
    });
    for (const [label, viewer, visible] of [
      ["owner", owner, 3], ["accepted crew", crew, 2], ["pending crew", pending, 1],
      ["stranger", stranger, 1], ["guest", null, 1],
    ] as const) {
      await t.test(`${label}: bootstrap, list, details, totals, reactions and media agree`, async () => {
        const expected = rides.slice(0, visible).map(r => r.id).sort();
        const bootstrap = await request("/data", viewer);
        assert.equal(bootstrap.status, 200);
        assert.deepEqual(bootstrap.body.collections.Ride.filter((r: any) => r.created_by_id === owner).map((r: any) => r.id).sort(), expected);
        for (const entity of ["Ride", "RideComment", "RideKudos"]) {
          const query = encodeURIComponent(JSON.stringify({ created_by_id: owner }));
          const list = await request(`/entities/${entity}?query=${query}`, viewer);
          assert.equal(list.status, 200);
          assert.equal(list.body.items.length, visible);
          const count = await request(`/entities/${entity}/count?query=${query}`, viewer);
          assert.equal(count.body, visible);
          const aggregate = await request(`/entities/${entity}/aggregate`, viewer, "POST", { query: { created_by_id: owner }, ...(entity === "Ride" ? { sum: ["distance_mi"] } : {}) });
          assert.equal(aggregate.body.rows[0].count, visible);
          if (entity === "Ride") assert.equal(aggregate.body.rows[0].sum_distance_mi, visible);
          for (const row of (await request(`/entities/${entity}`, owner)).body.items.filter((r: any) => r.created_by_id === owner)) {
            const allowed = expected.includes(entity === "Ride" ? row.id : row.ride_id);
            assert.equal((await request(`/entities/${entity}/${row.id}`, viewer)).status, allowed ? 200 : 404);
          }
        }
        for (const [i, ride] of rides.entries()) {
          const allowed = expected.includes(ride.id);
          const image = await request(`/media/${photoIds[i]}`, viewer);
          assert.equal(image.status, allowed ? 200 : 404);
          assert.match(image.headers.get("cache-control") ?? "", /no-store/);
          assert.match(image.headers.get("vary") ?? "", /Cookie/);
        }
      });
    }
    await t.test("strangers cannot react to, relocate comments onto, or rehost a private ride", async () => {
      for (const entity of ["RideComment", "RideKudos"]) {
        assert.equal((await request(`/entities/${entity}`, stranger, "POST", { ride_id: rides[2].id, body: "Not allowed" })).status, 404);
      }
      assert.equal((await request("/entities/Road", stranger, "POST", { name: prefix, region: "Fixture", photo_url: `/api/redline/media/${photoIds[2]}` })).status, 400);
      assert.equal((await request("/entities/Ride", stranger, "POST", { title: prefix, ride_date: "2026-11-26", distance_mi: 1, photos: [`https://old-host.invalid/api/redline/media/${photoIds[2]}`] })).status, 400);
      const comment = await request("/entities/RideComment", stranger, "POST", { ride_id: rides[0].id, body: "Public comment" });
      const edited = await request(`/entities/RideComment/${comment.body.id}`, stranger, "PATCH", { body: "Still public", ride_id: rides[2].id });
      assert.equal(edited.body.ride_id, rides[0].id);
    });
    await t.test("a public profile reference cannot bypass a private photo audience", async () => {
      await pool.query("UPDATE riders SET avatar_url=$1 WHERE created_by_id=$2", [`https://old-host.invalid/api/redline/media/${photoIds[2]}`, owner]);
      assert.equal((await request(`/media/${photoIds[2]}`, stranger)).status, 404);
      assert.equal((await request(`/media/${photoIds[2]}`, owner)).status, 200);
    });
    await t.test("crew departure and visibility edits revoke access immediately", async () => {
      const edge = (await pool.query("SELECT id FROM friendships WHERE requester_id=$1 AND recipient_id=$2", [owner, crew])).rows[0];
      assert.equal((await request(`/entities/Friendship/${edge.id}`, crew, "DELETE")).status, 204);
      assert.equal((await request(`/entities/Ride/${rides[1].id}`, crew)).status, 404);
      assert.equal((await request(`/media/${photoIds[1]}`, crew)).status, 404);
      const snapshot = (await request(`/entities/Ride/${rides[0].id}`, owner)).body;
      assert.equal((await request(`/entities/Ride/${rides[0].id}`, owner, "PATCH", { visibility: "private", expected_visibility_revision: snapshot.visibility_revision })).status, 200);
      assert.equal((await request(`/entities/Ride/${rides[0].id}`, null)).status, 404);
      assert.equal((await request(`/media/${photoIds[0]}`, null)).status, 404);
    });
    await t.test("crossed riders never exposes an inaccessible ride", async () => {
      const mine = await request("/entities/Ride", stranger, "POST", {
        title: prefix, ride_date: "2026-11-26", visibility: "private", distance_mi: 1,
        route_points: [{ lat: 40, lng: -105, t: timestamp }, { lat: 40.001, lng: -105, t: timestamp + 1000 }],
      });
      const crossed = await request(`/crossed/${mine.body.id}`, stranger);
      assert.equal(crossed.status, 200);
      assert.ok(!crossed.body.some((r: any) => rides.some(x => x.id === r.id)));
      assert.equal((await request(`/crossed/${mine.body.id}`, owner)).status, 403);
    });
    await t.test("new rides default to crew and concurrent recording retries save once", async () => {
      const data = { title: prefix + "-retry", ride_date: "2026-11-26", idempotency_key: prefix + "-recording", distance_mi: 1 };
      const [first, retry] = await Promise.all([request("/entities/Ride", owner, "POST", data), request("/entities/Ride", owner, "POST", data)]);
      assert.equal(first.status, 201);
      assert.equal(retry.status, 201);
      assert.equal(first.body.id, retry.body.id);
      assert.equal(first.body.visibility, "crew");
      const count = await pool.query("SELECT count(*)::int AS count FROM rides WHERE created_by_id=$1 AND idempotency_key=$2", [owner, data.idempotency_key]);
      assert.equal(count.rows[0].count, 1);
    });
    await t.test("the current phase exposes no discovery endpoints or automatic matching jobs", async () => {
      for (const viewer of [owner, null]) {
        for (const [path, method] of [
          ["/discovery", "GET"], ["/discovery/nearby?lat=39.7&lng=-105", "GET"],
          ["/discovery/backfill", "POST"], ["/discovery/process", "POST"],
        ]) {
          const result = await request(path, viewer, method);
          assert.equal(result.status, 404);
          assert.equal(result.body.error, "Road discovery is not available in this phase.");
        }
      }
      const queued = await pool.query("SELECT count(*)::int AS n FROM discovery_jobs WHERE user_id=ANY($1::text[])", [people]);
      assert.equal(queued.rows[0].n, 0, "Ride saves must not schedule deferred road matching.");
    });
  } finally {
    await pool.query("DELETE FROM discovery_jobs WHERE user_id=ANY($1::text[])", [people]);
    for (const table of ["ride_comments", "ride_kudos", "rides", "friendships", "riders", "roads", "redline_media"]) {
      await pool.query(`DELETE FROM "${table}" WHERE created_by_id=ANY($1::text[])`, [people]);
    }
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [people]);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    const after = await pool.query("SELECT id,visibility FROM rides WHERE id=ANY($1::text[]) ORDER BY id", [original.rows.map(r => r.id)]);
    assert.deepEqual(after.rows, original.rows.sort((a, b) => a.id.localeCompare(b.id)));
    await pool.end();
  }
});
