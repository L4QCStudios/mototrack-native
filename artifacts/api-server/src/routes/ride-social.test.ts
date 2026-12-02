import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./redline";
import { matchSavedPair } from "../lib/social/worker";
import { userHash, purgeExpiredRaw } from "../lib/social/store";
test("saved rides, privacy, shared groups, events and staged uploads stay owner-scoped", async t => {
  const prefix = "social-fixture-" + randomUUID();
  const people = ["owner", "mate", "stranger", "minor", "unknown"].map(s => prefix + s);
  const [owner, mate, stranger, minor, unknown] = people as [string, string, string, string, string];
  const app = express(), failures: string[] = [];
  app.use(express.json({ limit: "16mb" }));
  app.use((req, _res, next) => {
    Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
      { [Symbol.for("@clerk/express.auth")]: true }), log: { error({ err }: any) { failures.push(err?.message); } } }); next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const request = async (path: string, uid: string | null = owner, method = "GET", data?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, { method,
      headers: { ...(uid ? { "x-fixture-viewer": uid } : {}), ...(data ? { "content-type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined });
    return { status: r.status, body: r.status === 204 ? null : await r.json() as any };
  };
  const action = (uid: string, data: unknown) => request("/social/action", uid, "POST", data);
  const start = Date.now() - 700000;
  const points = (offset = 0) => Array.from({ length: 331 }, (_, i) => ({ lat: 40 + i * 30 / 111195, lng: -105 + offset, t: start + i * 2000, accuracy: 5, speed: 15, heading: 0 }));
  const save = (uid: string, extra: Record<string, unknown> = {}) => request("/entities/Ride", uid, "POST", {
    title: prefix, ride_date: new Date().toISOString().slice(0, 10), distance_mi: 1, duration_min: 11,
    avg_speed_mph: 6, visibility: "public", idempotency_key: randomUUID(), route_points: points(), ...extra });
  const dbRide = async (id: string) => (await pool.query("SELECT * FROM rides WHERE id=$1", [id])).rows[0];
  let a: any, b: any, kid: any, event: any, groupId = "";
  try {
    for (const id of people) {
      await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Social fixture')", [id, id + "@example.invalid"]);
      await pool.query("INSERT INTO riders(id,created_by_id,display_name,handle,friend_code) VALUES($1,$2,'Social fixture',$3,$4)", [randomUUID(), id, id.slice(-10), randomUUID()]);
    }
    await t.test("consent defaults and server-side age checks fail closed", async () => {
      const state = await request("/social");
      assert.equal(state.status, 200, failures.join()); assert.equal(state.body.settings.group_tagging, true);
      assert.equal(state.body.settings.passed_discovery, false); assert.equal(state.body.settings.is_adult, false);
      assert.equal((await action(owner, { kind: "privacy.update", passed_discovery: true })).status, 400);
      for (const id of [owner, mate, stranger]) assert.equal((await action(id, { kind: "privacy.update", birth_date: "1990-01-01", passed_discovery: id === mate, onboarding_done: true })).status, 200);
      assert.equal((await action(minor, { kind: "privacy.update", birth_date: "2015-01-01", passed_discovery: true })).status, 400);
      assert.equal((await action(minor, { kind: "privacy.update", birth_date: "2015-01-01" })).status, 200);
      assert.equal((await request("/social", null)).status, 401);
    });
    await t.test("owner detail alone exposes retained raw samples; minors and unknown ages are not discovered", async () => {
      a = (await save(owner, { visibility: "private" })).body; b = (await save(mate, { route_points: points(.0003) })).body;
      kid = (await save(minor)).body; const unk = (await save(unknown)).body;
      assert.ok(a.id && b.id && kid.id && unk.id, failures.join());
      assert.equal((await request("/entities/Ride/" + a.id, owner)).body.route_points.length, 331);
      const visible = (await request("/entities/Ride/" + b.id, stranger)).body;
      assert.deepEqual(visible.route_points, []); assert.ok(visible.simplified_route.length);
      assert.ok(visible.simplified_route.every((p: any) => !("t" in p) && !("accuracy" in p) && !("heading" in p)));
      for (const id of [kid.id, unk.id]) assert.equal((await request("/entities/Ride/" + id, stranger)).status, 404);
      assert.equal((await request("/entities/Ride/" + a.id, stranger)).status, 404);
    });
    await t.test("Crew → Public → Crew immediately changes detail, bootstrap and stranger access without changing credits", async () => {
      const friendshipId = randomUUID();
      const ride = (await save(owner, { visibility: "crew", route_points: [] })).body;
      let revision = ride.visibility_revision;
      await pool.query(`INSERT INTO friendships(id,created_by_id,requester_id,recipient_id,status)
        VALUES($1,$2,$2,$3,'accepted')`, [friendshipId, owner, mate]);
      for (const visibility of ["crew", "public", "crew"]) {
        const updated = await request("/entities/Ride/" + ride.id, owner, "PATCH", { visibility, expected_visibility_revision: revision });
        assert.equal(updated.status, 200); assert.equal(updated.body.visibility, visibility);
        revision = updated.body.visibility_revision;
        assert.equal((await request("/entities/Ride/" + ride.id, owner)).body.visibility, visibility);
        assert.equal((await request("/entities/Ride/" + ride.id, mate)).status, 200);
        assert.equal((await request("/entities/Ride/" + ride.id, stranger)).status, visibility === "public" ? 200 : 404);
        const feed = (await request("/data", stranger)).body.collections.Ride;
        assert.equal(feed.some((r: any) => r.id === ride.id), visibility === "public");
        assert.equal((await dbRide(ride.id)).visibility, visibility);
      }
      assert.equal((await request("/entities/Ride/" + ride.id, stranger, "PATCH", { visibility: "public" })).status, 403);
      assert.equal((await dbRide(ride.id)).visibility, "crew");
      assert.equal((await request("/entities/Ride/" + ride.id, owner, "DELETE")).status, 204);
      await pool.query("DELETE FROM friendships WHERE id=$1", [friendshipId]);
      assert.equal((await request("/usage", owner)).body.used, 1);
    });
    await t.test("two isolated phones cannot overwrite newer audiences, including ABA and simultaneous writes", async () => {
      const ride = (await save(owner, { visibility: "crew", route_points: [], distance_mi: 0.1 })).body;
      assert.ok(ride.id && ride.visibility_revision, failures.join());
      const path = "/entities/Ride/" + ride.id;
      const usage = (await request("/usage", owner)).body;
      // Independent snapshots: neither client sees the other's response/cache.
      const phone = () => {
        let snapshot: any;
        return {
          async refresh() {
            const result = await request(path, owner);
            assert.equal(result.status, 200);
            snapshot = structuredClone(result.body);
            return snapshot;
          },
          async choose(visibility: string) {
            const result = await request(path, owner, "PATCH", {
              visibility, expected_visibility_revision: snapshot.visibility_revision,
            });
            if (result.status === 200) snapshot = structuredClone(result.body);
            return result;
          },
        };
      };
      const first = phone(), second = phone();
      try {
        const original = await first.refresh(); await second.refresh();
        assert.equal((await request(path, owner, "PATCH", { visibility: "private" })).status, 428);
        for (const revision of [null, "", "not-a-revision"])
          assert.equal((await request(path, owner, "PATCH", { visibility: "public", expected_visibility_revision: revision })).status, 400);
        assert.equal((await request(path, stranger, "PATCH", { visibility: "private", expected_visibility_revision: original.visibility_revision })).status, 403);
        assert.equal((await request(path, null, "PATCH", { visibility: "private", expected_visibility_revision: original.visibility_revision })).status, 401);
        assert.equal((await request(path, owner, "PATCH", { visibility: "public", expected_visibility_revision: a.visibility_revision })).status, 409,
          "A revision for a different ride must not authorize this edit");
        const publicRide = await first.choose("public");
        assert.equal(publicRide.status, 200);
        assert.notEqual(publicRide.body.visibility_revision, original.visibility_revision);
        for (const visibility of ["crew", "public", "private"]) {
          const conflict = await second.choose(visibility);
          assert.equal(conflict.status, 409);
          assert.match(conflict.body.error, /changed on another device/);
          assert.equal(conflict.body.route_points, undefined);
          assert.equal((await dbRide(ride.id)).visibility, "public");
        }
        assert.equal((await request(path, stranger)).body.visibility_revision, undefined);
        const fresh = await second.refresh();
        assert.equal(fresh.visibility, "public");
        assert.equal((await second.choose("private")).status, 200);
        assert.equal((await request(path, stranger)).status, 404);
        assert.equal((await second.choose("public")).status, 200);
        assert.equal((await first.choose("crew")).status, 409,
          "Public -> Private -> Public must not make an old Public revision current again");

        await first.refresh(); await second.refresh();
        const barrier = await pool.connect();
        let pending: Promise<any[]> | undefined;
        try {
          await barrier.query("BEGIN");
          const pid = (await barrier.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
          await barrier.query("SELECT id FROM redline_users WHERE id=$1 FOR UPDATE", [owner]);
          pending = Promise.all([first.choose("crew"), second.choose("private")]);
          let waiting = 0;
          for (let attempt = 0; attempt < 100; attempt++) {
            waiting = (await pool.query(`WITH RECURSIVE blocked(pid) AS (
              SELECT pid FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))
              UNION SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid=ANY(pg_blocking_pids(a.pid))
            ) SELECT count(*)::int AS n FROM blocked`, [pid])).rows[0].n;
            if (waiting >= 2) break;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          assert.ok(waiting >= 2, "Both HTTP clients must pass preflight and wait on the owner's write lock");
          await barrier.query("COMMIT");
          const results = await pending;
          assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
          const winner = results.find(result => result.status === 200)!;
          const stored = await dbRide(ride.id);
          assert.equal(stored.visibility, winner.body.visibility);
          assert.equal(stored.visibility_revision, winner.body.visibility_revision);
        } finally {
          await barrier.query("ROLLBACK"); barrier.release();
          if (pending) await pending;
        }
        const current = (await request(path, owner)).body;
        assert.equal((await request(path, owner, "PATCH", {
          notes: "Fixture metadata edit", visibility_revision: randomUUID(),
        })).status, 200);
        assert.equal((await dbRide(ride.id)).visibility_revision, current.visibility_revision,
          "Client-supplied read-only revisions and unrelated metadata must not rotate the audience version");
        const after = (await request("/usage", owner)).body;
        for (const key of ["used", "allowed", "bonus", "is_pro"]) assert.equal(after[key], usage[key], key);
        assert.equal((await request(path, owner, "DELETE")).status, 204);
        assert.equal((await first.choose("public")).status, 404);
      } finally {
        await pool.query("DELETE FROM rides WHERE id=$1 AND created_by_id=$2", [ride.id, owner]);
        assert.equal((await pool.query("SELECT 1 FROM rides WHERE id=$1", [ride.id])).rowCount, 0);
      }
    });
    await t.test("passing is asymmetric opt-in, private to the recording owner, with no encounter push", async () => {
      assert.equal((await request("/entities/Rider/" + mate, owner)).body.created_by_id, mate);
      await matchSavedPair(await dbRide(a.id), await dbRide(b.id));
      await matchSavedPair(await dbRide(a.id), await dbRide(kid.id));
      const found = await request("/social/encounters/" + a.id, owner);
      assert.equal(found.body.length, 1); assert.equal(found.body[0].rider.user_id, mate);
      assert.ok(found.body[0].coarse_place.includes("approximate area"));
      assert.equal(+new Date(found.body[0].at) % 900000, 0, "exact pass times must not locate a peer on the owner's raw route");
      const sharedRide = (await request("/entities/Ride/" + b.id, owner)).body;
      assert.equal(sharedRide.started_at, undefined); assert.equal(sharedRide.ended_at, undefined);
      assert.equal(JSON.stringify(found.body).includes('"lat"'), false);
      assert.equal((await request("/social/encounters/" + a.id, stranger)).status, 403);
      assert.deepEqual((await request("/social/encounters/" + b.id, mate)).body, []);
      assert.equal((await pool.query("SELECT 1 FROM social_notifications WHERE kind='encounter' AND owner_id=ANY($1::text[])", [people])).rowCount, 0);
    });
    await t.test("two confirmations create one shared group without granting access to private rides", async () => {
      assert.equal((await request("/social", mate)).body.suggestions.length, 0, "a private ride must not leak through a group prompt");
      a = (await request("/entities/Ride/" + a.id, owner, "PATCH", { visibility: "public", expected_visibility_revision: a.visibility_revision })).body;
      await matchSavedPair(await dbRide(a.id), await dbRide(b.id));
      const social = (await request("/social", owner)).body;
      assert.equal(social.suggestions.length, 1); groupId = social.suggestions[0].id;
      assert.equal((await action(owner, { kind: "group.respond", target_id: groupId, decision: "confirmed" })).status, 200);
      assert.notEqual((await pool.query("SELECT status FROM ride_groups WHERE id=$1", [groupId])).rows[0].status, "confirmed");
      assert.equal((await action(mate, { kind: "group.respond", target_id: groupId, decision: "confirmed" })).status, 200);
      a = (await request("/entities/Ride/" + a.id, owner, "PATCH", { visibility: "private", expected_visibility_revision: a.visibility_revision })).body;
      const g = (await request("/social/groups/" + groupId, mate)).body;
      assert.equal(g.status, "confirmed"); assert.equal(g.rides.length, 1); assert.equal(g.rides[0].id, b.id);
      assert.ok(g.distance_mi > 6, "shared distance is recomputed from GPS, not the client-supplied one-mile billing statistic");
      assert.deepEqual((await request("/social/encounters/" + a.id, owner)).body, []);
      assert.equal((await request("/usage", owner)).body.used, 1);
    });
    await t.test("zones are owner-scoped and are applied on every shared read", async () => {
      const z = await action(mate, { kind: "zone.save", label: "Home fixture", lat: points(.0003)[0]!.lat, lng: -104.9997, radius_m: 300 });
      assert.equal(z.status, 200);
      assert.equal((await action(stranger, { kind: "zone.save", target_id: z.body.id, label: "Hijack", lat: 0, lng: 0, radius_m: 300 })).status, 404);
      const visible = (await request("/entities/Ride/" + b.id, stranger)).body;
      assert.ok(visible.simplified_route[0].lat > 40.002);
      assert.equal((await request("/entities/Ride/" + b.id, mate)).body.route_points.length, 331);
      assert.equal((await action(mate, { kind: "zone.save", target_id: z.body.id, label: "Work fixture", lat: 40, lng: -104.9997, radius_m: 500 })).status, 200);
    });
    await t.test("events retain RSVPs, suggest overlapping windows, and permission-filter aggregates", async () => {
      event = (await request("/entities/Event", owner, "POST", { title: prefix, event_date: new Date(start).toISOString().slice(0, 10),
        starts_at: new Date(start).toISOString(), ends_at: new Date(start + 700000).toISOString(), timezone: "America/Denver",
        location_lat: 40, location_lng: -105 })).body;
      assert.ok(event.invite_code, failures.join());
      assert.equal((await request("/entities/Event/" + event.id, owner, "PATCH", { ends_at: new Date(start - 1).toISOString() })).status, 400);
      assert.equal((await request("/entities/Event/" + event.id, owner, "PATCH", { timezone: "Not/A_Timezone" })).status, 400);
      assert.equal((await request("/entities/EventRsvp", mate, "POST", { event_id: event.id })).status, 201);
      assert.equal((await request(`/social/event-suggestions?started_at=${start}&ended_at=${start + 660000}`, mate)).body.length, 1);
      for (const [id, uid] of [[a.id, owner], [b.id, mate]]) assert.equal((await request("/entities/Ride/" + id, uid, "PATCH", { event_id: event.id })).status, 200);
      const shared = (await request("/social/events/" + event.id, stranger)).body;
      assert.equal(shared.rides.length, 1); assert.equal(shared.rides[0].id, b.id);
      assert.deepEqual(shared.rides[0].route_points, []);
    });
    await t.test("fractional phone GPS timestamps, chunk retries and finalize replay preserve one-credit accounting", async () => {
      const key = randomUUID(), pts = points().map(p => ({ ...p, t: p.t + .375 })), ended = pts.at(-1)!.t;
      const begin = await action(owner, { kind: "upload.begin", recording_key: key, point_count: pts.length, ended_at: ended });
      assert.equal(begin.status, 200, JSON.stringify(begin.body));
      const id = begin.body.id; assert.ok(id);
      const retry = await action(owner, { kind: "upload.begin", recording_key: key, point_count: pts.length, ended_at: ended });
      assert.equal(retry.status, 200); assert.equal(retry.body.id, id);
      assert.equal((await action(owner, { kind: "upload.begin", recording_key: key, point_count: pts.length + 1, ended_at: ended })).status, 409);
      assert.equal((await action(owner, { kind: "upload.begin", recording_key: key, point_count: pts.length, ended_at: ended + 1 })).status, 409);
      assert.equal((await action(stranger, { kind: "upload.points", target_id: id, offset: 0, points: pts })).status, 404);
      for (let i = 0; i < 2; i++) assert.equal((await action(owner, { kind: "upload.points", target_id: id, offset: 0, points: pts })).status, 200);
      assert.equal((await action(owner, { kind: "upload.points", target_id: id, offset: 0, points: [{ ...pts[0], lat: 41 }] })).status, 409);
      const distance = .512345, minutes = 1.125, average = distance * 60 / minutes, peak = 15 * 3600 / 1609.344;
      const input = { idempotency_key: key, upload_id: id, title: prefix, ride_date: new Date().toISOString().slice(0, 10),
        distance_mi: distance, duration_min: minutes, avg_speed_mph: average, max_speed_mph: peak, visibility: "private" };
      const first = await request("/entities/Ride", owner, "POST", input), replay = await request("/entities/Ride", owner, "POST", input);
      assert.ok(first.body.id, failures.join()); assert.equal(first.body.id, replay.body.id);
      const persisted = (await pool.query("SELECT avg_speed_mph, max_speed_mph FROM rides WHERE id=$1", [first.body.id])).rows[0];
      assert.equal(persisted.avg_speed_mph, average); assert.equal(persisted.max_speed_mph, peak);
      const detail = await request("/entities/Ride/" + first.body.id, owner);
      assert.equal(detail.body.avg_speed_mph, average); assert.equal(detail.body.max_speed_mph, peak);
      assert.equal((await pool.query("SELECT 1 FROM rides WHERE created_by_id=$1 AND idempotency_key=$2", [owner, key])).rowCount, 1);
      assert.equal((await pool.query("SELECT ts FROM ride_points WHERE ride_id=$1 ORDER BY n DESC LIMIT 1", [first.body.id])).rows[0].ts, ended);
      assert.equal((await request("/usage", owner)).body.used, 2);
      assert.equal((await pool.query("SELECT 1 FROM ride_uploads WHERE id=$1", [id])).rowCount, 0);
    });
    await t.test("manual invite groups use local opaque codes and explicit joins", async () => {
      // Execute the real client adapter without widening the server TS project.
      // The root test runner uses Node's TypeScript support; Expo checks its types.
      const clientModule = process.env.MOTOTRACK_TEST_ROOT
        ? pathToFileURL(resolve(process.env.MOTOTRACK_TEST_ROOT, "artifacts/redline/lib/group-invites.ts")).href
        : new URL("../../../redline/lib/group-invites.ts", import.meta.url).href;
      const { groupJoinCommand, normalizeGroupInviteCode } = await import(clientModule);
      let g = await action(owner, { kind: "group.create", name: "Fixture group" });
      for (let attempt = 0; attempt < 4 && !(/[a-z]/.test(g.body.code) && /[A-Z]/.test(g.body.code)); attempt++)
        g = await action(owner, { kind: "group.create", name: "Fixture group" });
      assert.ok(g.body.code.length >= 22);
      assert.match(g.body.code, /[a-z]/); assert.match(g.body.code, /[A-Z]/);
      const manual = groupJoinCommand(` ${g.body.code} `);
      const link = new URL("https://example.invalid/group-join");
      link.searchParams.set("code", g.body.code);
      const linked = groupJoinCommand(normalizeGroupInviteCode(link.searchParams.get("code")));
      assert.deepEqual(manual, linked);
      assert.equal((await action(stranger, manual)).status, 200);
      assert.equal((await action(stranger, linked)).status, 200);
      assert.equal((await request("/social/groups/" + g.body.id, mate)).status, 404);
      assert.equal((await action(mate, { kind: "group.join", code: "wrong" })).status, 404);
    });
    await t.test("blocking is bidirectional across profiles, feeds, aggregates and follows; reporting persists", async () => {
      assert.equal((await action(owner, { kind: "follow", target_id: mate })).status, 200);
      assert.equal((await action(owner, { kind: "report", target_id: mate, reason: "Fixture safety report" })).status, 200);
      assert.equal((await action(owner, { kind: "block", target_id: mate })).status, 200);
      const filter = encodeURIComponent(JSON.stringify({ created_by_id: mate }));
      for (const viewer of [owner, mate]) {
        const other = viewer === owner ? mate : owner;
        const q = encodeURIComponent(JSON.stringify({ created_by_id: other }));
        assert.deepEqual((await request("/entities/Rider?query=" + q, viewer)).body.items, []);
      }
      assert.equal((await request("/entities/Ride/count?query=" + filter, owner)).body, 0);
      assert.equal((await request("/social/events/" + event.id, mate)).status, 404);
      assert.equal((await action(mate, { kind: "follow", target_id: owner })).status, 404);
      assert.equal((await pool.query("SELECT 1 FROM rider_reports WHERE owner_id=$1 AND target_id=$2", [owner, mate])).rowCount, 1);
    });
    await t.test("ninety-day raw retention keeps an outline, not expired samples or exact bounds", async () => {
      const old = points(0).map(p => ({ ...p, t: p.t - 91 * 86400000 }));
      const archived = (await request("/entities/Ride", owner, "POST", {
        title: "Archived fixture", distance_mi: 1, duration_min: 11, visibility: "private",
        ride_date: new Date(old[0]!.t).toISOString().slice(0, 10), route_points: old,
        idempotency_key: randomUUID(),
      })).body;
      assert.ok(archived.id);
      await pool.query("INSERT INTO ride_points(ride_id,n,ts,lat,lng,accuracy) VALUES($1,0,$2,$3,$4,5)", [archived.id, old[0]!.t, old[0]!.lat, old[0]!.lng]);
      await purgeExpiredRaw(pool, owner);
      const saved = (await request("/entities/Ride/" + archived.id, owner)).body;
      assert.deepEqual(saved.route_points, []); assert.ok(saved.simplified_route.length > 1);
      const stored = await dbRide(archived.id);
      assert.deepEqual(stored.route_points, []); assert.equal(stored.min_lat, null);
      assert.equal((await pool.query("SELECT 1 FROM ride_points WHERE ride_id=$1", [archived.id])).rowCount, 0);
    });
    await t.test("account deletion removes raw data, matches and old-session access, not another rider's rides", async () => {
      const proof = (await request("/data", owner)).body.device_cleanup_proof;
      assert.ok(proof);
      assert.equal((await request("/social/device-status", undefined, "POST", { proof })).body.deleted, false);
      assert.equal((await request("/social/device-status", undefined, "POST", { proof: "0".repeat(64) + "." + "x".repeat(43) })).status, 403);
      assert.equal((await action(owner, { kind: "account.delete", confirmation: "wrong" })).status, 400);
      assert.equal((await action(owner, { kind: "account.delete", confirmation: "DELETE MY DATA" })).status, 200, failures.join());
      assert.equal((await request("/data", owner)).status, 401);
      assert.equal((await pool.query("SELECT 1 FROM rides WHERE created_by_id=$1", [owner])).rowCount, 0);
      assert.equal((await pool.query("SELECT 1 FROM ride_points WHERE ride_id=$1", [a.id])).rowCount, 0);
      assert.equal((await pool.query("SELECT 1 FROM ride_encounters WHERE ride_a=$1 OR ride_b=$1", [a.id])).rowCount, 0);
      assert.ok((await dbRide(b.id)).id);
      assert.equal((await request("/data", owner)).body.code, "ACCOUNT_DELETED");
      assert.equal((await request("/social/device-status", undefined, "POST", { proof })).body.deleted, true);
    });
  } finally {
    for (const table of ["ride_comments", "ride_kudos", "event_rsvps", "events", "rides", "riders", "friendships", "redline_media"])
      await pool.query(`DELETE FROM ${table} WHERE created_by_id=ANY($1::text[])`, [people]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [people]);
    await pool.query("DELETE FROM deleted_accounts WHERE user_hash=ANY($1::text[])", [people.map(userHash)]);
    await new Promise<void>(resolve => server.close(() => resolve())); await pool.end();
  }
});
