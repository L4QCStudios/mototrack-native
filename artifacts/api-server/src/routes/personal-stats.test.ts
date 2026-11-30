import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { GetPersonalStatsResponse } from "@workspace/api-zod";
import router from "./redline";

// Independent oracle for the screen's original calendar/paired-time definitions.
function statPeriod(ride: { ride_date: string }, mode: "month" | "season") {
  if (mode === "month") return ride.ride_date.slice(0, 7);
  const year = Number(ride.ride_date.slice(0, 4)), month = Number(ride.ride_date.slice(5, 7));
  if (month <= 2) return `${year - 1}-12`;
  return `${year}-${String(Math.floor(month / 3) * 3).padStart(2, "0")}`;
}
function periodAverageMph(rides: { distance_mi: number | null; duration_min: number | null }[]) {
  const pairs = rides.filter(r => typeof r.distance_mi === "number" && Number.isFinite(r.distance_mi) && r.distance_mi >= 0 &&
    typeof r.duration_min === "number" && Number.isFinite(r.duration_min) && r.duration_min > 0);
  const seconds = pairs.reduce((sum, r) => sum + r.duration_min! * 60, 0);
  return seconds > 0 ? pairs.reduce((sum, r) => sum + r.distance_mi!, 0) * 3600 / seconds : null;
}

test("complete private history, period definitions and committed ride mutations", async () => {
  const people = [0, 1, 2].map(() => `stats-fixture-${randomUUID()}`);
  const [owner, other, empty] = people as [string, string, string];
  const app = express();
  const failures: string[] = [];
  app.use(express.json());
  // Test-only identity harness; never installed in the running application.
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: req.header("x-fixture") || null, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true }),
      log: { error(context: { err?: Error }) { failures.push(context.err?.message ?? "Unknown failure"); } },
    });
    next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  async function request(actor: string | null, path = "/stats", method = "GET", data?: unknown) {
    const response = await fetch(`http://127.0.0.1:${port}/api/redline${path}`, {
      method, headers: { ...(actor ? { "x-fixture": actor } : {}), "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    return { status: response.status, headers: response.headers, body: (response.status === 204 ? null : await response.json()) as any };
  }
  const read = async (actor = owner, path = "/stats") => {
    const result = await request(actor, path);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.match(result.headers.get("cache-control")!, /private.*no-store/);
    return GetPersonalStatsResponse.parse(result.body);
  };
  try {
    await pool.query("INSERT INTO redline_users(id,email,full_name) SELECT x,x||'@example.invalid','Stats fixture' FROM unnest($1::text[]) x", [people]);
    // 1,205 recent rides plus old rides that would have fallen outside the old cap.
    // No genuine rider rows are written or updated by this fixture.
    await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,distance_mi,duration_min,ride_type,visibility,created_date)
      SELECT $1||'-bulk-'||n,$1,'Recent fixture','2026-11-15',1,2,'Cruise',
        CASE n%3 WHEN 0 THEN 'private' WHEN 1 THEN 'crew' ELSE 'public' END,'2026-11-15'::timestamptz
      FROM generate_series(1,1205) n`, [owner]);
    const fixtures = [
      ["2025-12-01", 100, 60, "Touring"],
      ["2026-01-31", 10, 30, "Cruise"],
      ["2026-02-28", 5, 0, null],
      ["2026-02-28", 7, null, "Touring"],
      ["2026-02-28", null, 20, null],
      ["2026-02-28", 0, 10, "Cruise"],
      ["2026-03-01", 20, 10, "Cruise"],
      ["2026-05-31", 2, 2, "Cruise"],
      ["2026-06-01", 3, 2, "Cruise"],
      ["2026-08-31", 4, 2, "Cruise"],
      ["2026-09-01", 5, 2, "Cruise"],
      ["2026-12-01", 6, 2, "Cruise"],
      ["2027-02-28", 7, 2, "Cruise"],
    ];
    for (const [i, [date, miles, minutes, type]] of fixtures.entries()) {
      await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,distance_mi,duration_min,ride_type,visibility,created_date)
        VALUES($1,$2,'Older fixture',$3,$4,$5,$6,'private','2025-01-01')`,
      [`${owner}-old-${i}`, owner, date, miles, minutes, type]);
    }
    await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,distance_mi,is_deleted)
      VALUES($1,$2,'Deleted fixture','2025-12-01',99999,true),($3,$4,'Other account','2025-12-01',88888,false)`,
    [`${owner}-deleted`, owner, `${other}-ride`, other]);

    assert.equal((await request(null)).status, 401);
    const summary = await read();
    assert.equal(summary.ride_count, 1218);
    assert.equal(summary.months.find(m => m.key === "2026-11")!.ride_count, 1205);
    assert.ok(JSON.stringify(summary).length < 12000, "summary must not contain one item per ride");
    assert.equal(summary.owner_id, owner);
    assert.deepEqual(await read(owner, `/stats?owner_id=${other}&created_by_id=${other}`), summary);
    assert.equal((await read(other)).distance_mi, 88888);
    assert.deepEqual(await read(empty), { owner_id: empty, ride_count: 0, distance_mi: 0, months: [], seasons: [] });

    // Compare every metric and season against the previous client definitions.
    const original = (await pool.query("SELECT r.*,r.ride_date::text FROM rides r WHERE created_by_id=$1 AND is_deleted=false ORDER BY r.ride_date DESC,created_date DESC,id DESC", [owner])).rows;
    assert.equal(summary.distance_mi, original.reduce((a, r) => a + (r.distance_mi ?? 0), 0));
    for (const mode of ["month", "season"] as const) {
      const periods = mode === "month" ? summary.months : summary.seasons;
      const expectedKeys = [...new Set(original.map(r => statPeriod(r, mode)))].sort().reverse();
      assert.deepEqual(periods.map(p => p.key), expectedKeys);
      for (const p of periods) {
        const rides = original.filter(r => statPeriod(r, mode) === p.key);
        assert.equal(p.ride_count, rides.length);
        assert.equal(p.distance_mi, rides.reduce((a, r) => a + (r.distance_mi ?? 0), 0));
        assert.equal(p.duration_min, rides.reduce((a, r) => a + (r.duration_min ?? 0), 0));
        const expectedAvg = periodAverageMph(rides);
        if (expectedAvg === null) assert.equal(p.average_mph, null);
        else assert.ok(Math.abs(p.average_mph! - expectedAvg) < 1e-10);
        const longest = rides.reduce((a, r) => (r.distance_mi ?? 0) > (a.distance_mi ?? 0) ? r : a);
        assert.equal(p.longest!.id, longest.id);
        assert.equal(p.longest!.title, longest.title);
        assert.equal(p.longest!.distance_mi, longest.distance_mi ?? 0);
        const types = new Map<string, number>();
        for (const r of rides) types.set(r.ride_type ?? "Other", (types.get(r.ride_type ?? "Other") ?? 0) + (r.distance_mi ?? 0));
        assert.deepEqual(Object.fromEntries(p.ride_types.map(t => [t.ride_type, t.distance_mi])), Object.fromEntries(types));
      }
    }
    const winter = summary.seasons.find(p => p.key === "2025-12")!;
    assert.equal(winter.ride_count, 6);
    assert.equal(winter.average_mph, 66);
    assert.equal(winter.longest!.distance_mi, 100);
    assert.equal(summary.months.find(m => m.key === "2026-02")!.average_mph, 0);
    assert.equal(summary.seasons.find(p => p.key === "2026-12")!.ride_count, 2);

    const created = await request(empty, "/entities/Ride", "POST", {
      title: "New fixture", ride_date: "2025-12-31", distance_mi: 2, duration_min: 4, ride_type: "Leisure", visibility: "private",
    });
    assert.equal(created.status, 201, JSON.stringify({ body: created.body, failures }));
    assert.equal((await read(empty)).distance_mi, 2);
    const edited = await request(empty, `/entities/Ride/${created.body.id}`, "PATCH", {
      title: "Edited fixture", ride_date: "2026-03-01", distance_mi: 3, duration_min: 3, ride_type: "Touring",
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const afterEdit = await read(empty);
    assert.equal(afterEdit.months[0]!.key, "2026-03");
    assert.equal(afterEdit.seasons[0]!.key, "2026-03");
    assert.equal(afterEdit.months[0]!.average_mph, 60);
    assert.deepEqual(afterEdit.months[0]!.ride_types, [{ ride_type: "Touring", distance_mi: 3 }]);
    assert.equal(afterEdit.months[0]!.longest!.title, "Edited fixture");
    assert.equal((await request(empty, `/entities/Ride/${created.body.id}`, "DELETE")).status, 204);
    assert.equal((await read(empty)).ride_count, 0);
  } finally {
    // Cascading cleanup is restricted to this run's randomly named fixture accounts.
    await pool.query("DELETE FROM rides WHERE created_by_id=ANY($1::text[])", [people]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [people]);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
  }
});
