import assert from "node:assert/strict";
import test from "node:test";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import express from "express";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import { pool } from "@workspace/db";
import { GetPersonalStatsResponse } from "@workspace/api-zod";
import router from "../routes/redline";
import { personalStats } from "./personal-stats";

const owner = "stats-performance-owner", other = "stats-performance-other-0";
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
type Plan = Record<string, any>;
function nodes(plan: Plan): Plan[] { return [plan, ...(plan.Plans ?? []).flatMap(nodes)]; }

test("50-year stats remain account-indexed, narrow and bounded at scale", { timeout: 240_000 }, async () => {
  const client = await pool.connect();
  const originalQuery = pool.query;
  let server: Server | undefined;
  const report: { scenarios: Record<string, any>[] } = { scenarios: [] };
  const output = path.resolve(process.env.MOTOTRACK_TEST_ROOT ?? process.cwd(), "generated-artifacts/stats-performance");
  const save = async () => {
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  };
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout='20s'");
    await client.query("SET LOCAL search_path=pg_temp,pg_catalog");
    // Structure only: no public rows are copied, counted, seeded or benchmarked.
    for (const table of ["rides", "redline_users", "deleted_accounts"]) {
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
      const resolved = await client.query("SELECT relnamespace=pg_my_temp_schema() AS isolated FROM pg_class WHERE oid=$1::regclass", [table]);
      assert.equal(resolved.rows[0].isolated, true, `${table} must resolve to this session's temporary relation`);
    }
    await client.query(`INSERT INTO pg_temp.redline_users(id,email,full_name)
      SELECT x,x||'@example.invalid','Performance fixture' FROM unnest($1::text[]) x`,
    [[owner, "stats-performance-empty", ...Array.from({ length: 25 }, (_, i) => `stats-performance-other-${i}`)]]);
    // Only this isolated test worker's pool is redirected. The running API's
    // pool/process and its real rider data are never touched.
    pool.query = client.query.bind(client) as typeof pool.query;
    const app = express();
    app.use((req, _res, next) => {
      Object.assign(req, {
        auth: Object.assign(() => ({ userId: req.header("x-fixture") ?? null, tokenType: "session_token" }),
          { [Symbol.for("@clerk/express.auth")]: true }),
        log: { error() {} },
      });
      next();
    });
    app.use("/api/redline", router);
    server = createServer(app).listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline/stats`;
    async function request(actor: string | null, suffix = "") {
      const start = performance.now();
      const res = await fetch(url + suffix, { headers: actor ? { "x-fixture": actor } : {} });
      const text = await res.text();
      return { status: res.status, cache: res.headers.get("cache-control"), body: JSON.parse(text),
        bytes: Buffer.byteLength(text), ms: performance.now() - start };
    }
    async function insertOwner(start: number, count: number) {
      await client.query(`INSERT INTO pg_temp.rides(id,created_by_id,title,ride_date,distance_mi,duration_min,ride_type,visibility,created_date)
        SELECT $1||lpad(n::text,8,'0'),$1,'Performance fixture',
          date '1976-01-01'+(n%600)*interval '1 month',10,20,
          (ARRAY['Cruise','Touring','Track Day','Commuting','Other'])[(n/600)%5+1],
          (ARRAY['private','crew','public'])[n%3+1],timestamptz '2026-01-01'+n*interval '1 second'
        FROM generate_series($2::int,$2::int+$3::int-1) n`, [owner, start, count]);
    }
    async function scenario(name: string, count: number, selective = false) {
      await client.query("ANALYZE pg_temp.rides");
      let sql = "", params: unknown[] = [];
      const queryMs: number[] = [], totalMs: number[] = [], httpMs: number[] = [];
      const measured = { query: async (text: string, values: unknown[]) => {
        sql = text; params = values;
        const start = performance.now();
        const result = await client.query(text, values);
        queryMs.push(performance.now() - start);
        return result;
      } } as Parameters<typeof personalStats>[0];
      let stats: Awaited<ReturnType<typeof personalStats>> | undefined;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        stats = await personalStats(measured, owner);
        totalMs.push(performance.now() - start);
      }
      assert.ok(stats);
      assert.equal(stats.ride_count, count);
      assert.equal(stats.distance_mi, count * 10);
      assert.equal(stats.months.length, 600);
      assert.equal(stats.seasons.length, 201);
      for (const p of [...stats.months, ...stats.seasons]) {
        assert.equal(p.duration_min, p.ride_count * 20);
        assert.equal(p.distance_mi, p.ride_count * 10);
        assert.equal(p.average_mph, 30);
      }
      let bytes = 0;
      for (let i = 0; i < 3; i++) {
        const response = await request(owner);
        assert.equal(response.status, 200);
        assert.match(response.cache!, /private.*no-store/);
        assert.deepEqual(GetPersonalStatsResponse.parse(response.body), stats);
        bytes = response.bytes; httpMs.push(response.ms);
      }
      const explained = (await client.query(`EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) ${sql}`, params)).rows[0]["QUERY PLAN"][0];
      const planNodes = nodes(explained.Plan);
      const payloadColumns = /\b(route_points|trace|photos|simplified_route)\b/;
      assert.ok(planNodes.every(n => !(n.Output ?? []).some((o: string) => payloadColumns.test(o))), "Aggregation must not project route/photo payloads");
      const stage = { name, ride_count: count, response_bytes: bytes, sql_ms: queryMs, total_ms: totalMs,
        http_ms: httpMs, median_sql_ms: median(queryMs), median_http_ms: median(httpMs), explain: explained };
      report.scenarios.push(stage);
      await save(); // Preserve evidence even when a measured regression fails.
      console.log(JSON.stringify({ ...stage, explain: undefined }));
      assert.ok(bytes < 750_000, "50 years of periods must remain bounded, not return individual rides");
      assert.ok(count < 50_000 || planNodes.filter(n => n["CTE Name"] === "eligible").every(n => n["Actual Loops"] <= 3),
        "Do not repeatedly rescan the entire eligible history once per month");
      if (selective) assert.ok(planNodes.some(n => /\bcreated_by_id\b/.test(n["Index Cond"] ?? "")),
        "Unrelated accounts must be excluded by a costed owner-index access path");
      assert.ok(stage.median_sql_ms < 2_000, "50,000 fixture rides must aggregate within the 2s regression ceiling");
      assert.ok(stage.median_http_ms < 3_000, "The actual HTTP endpoint must stay within the 3s regression ceiling");
      return { ...stage, stats };
    }
    assert.equal((await request(null)).status, 401);
    await insertOwner(0, 1_000);
    await client.query(`INSERT INTO pg_temp.rides(id,created_by_id,title,ride_date,distance_mi,is_deleted)
      SELECT 'deleted-'||n,$1,'Deleted fixture','2025-01-01',999999,true FROM generate_series(1,1000) n`, [owner]);
    const small = await scenario("1000-rides-50-years", 1_000);
    await insertOwner(1_000, 49_000);
    const large = await scenario("50000-rides-50-years", 50_000);
    assert.ok(large.response_bytes < small.response_bytes * 2.5, "Response growth must follow periods/types, not 50x more rides");
    await client.query(`INSERT INTO pg_temp.rides(id,created_by_id,title,ride_date,distance_mi,duration_min)
      SELECT 'noise-'||n,'stats-performance-other-'||(n%25),'Unrelated fixture','2025-01-01',999,20
      FROM generate_series(0,499999) n`);
    const noisy = await scenario("plus-500000-unrelated-rides", 50_000, true);
    assert.deepEqual(noisy.stats, large.stats);
    assert.equal(noisy.response_bytes, large.response_bytes);
    assert.ok(noisy.median_sql_ms <= Math.max(large.median_sql_ms * 3, large.median_sql_ms + 250),
      "Unrelated-account growth must not cause table-wide work");
    const points = Array.from({ length: 2_000 }, (_, i) => ({ lat: 40 + i / 1e5, lng: -112 + i / 1e5, t: i * 1_000, speed: i % 70 }));
    await client.query(`UPDATE pg_temp.rides SET route_points=$2::jsonb,trace=$2::jsonb,simplified_route=$2::jsonb,photos=$3::text[]
      WHERE id IN (SELECT id FROM pg_temp.rides WHERE created_by_id=$1 AND NOT is_deleted ORDER BY id LIMIT 500)`,
    [owner, JSON.stringify(points), Array.from({ length: 100 }, (_, i) => `fixture-only-photo-${i}-${"x".repeat(100)}`)]);
    const payload = (await client.query(`SELECT sum(octet_length(route_points::text)+octet_length(trace::text)+
      octet_length(simplified_route::text)+octet_length(photos::text))::bigint AS bytes FROM pg_temp.rides WHERE created_by_id=$1`, [owner])).rows[0];
    const wide = await scenario("plus-large-route-photo-payloads", 50_000, true);
    report.scenarios.at(-1)!.fixture_payload_logical_bytes = Number(payload.bytes);
    assert.ok(Number(payload.bytes) > 100_000_000, "The wide fixture must genuinely exercise large payloads");
    assert.deepEqual(wide.stats, large.stats);
    assert.equal(wide.response_bytes, large.response_bytes);
    assert.ok(wide.median_sql_ms <= Math.max(noisy.median_sql_ms * 2, noisy.median_sql_ms + 250),
      "Payload bytes must not become aggregation work");
    assert.deepEqual((await request(owner, `?owner_id=${other}&created_by_id=${other}`)).body, wide.stats);
    assert.equal((await request(other)).body.ride_count, 20_000);
    assert.equal((await request("stats-performance-empty")).body.ride_count, 0);
  } finally {
    try {
      if (server) {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
      }
    } finally {
      pool.query = originalQuery;
      try { await client.query("ROLLBACK"); } finally { client.release(); await pool.end(); }
      // Evidence failures must not keep the temporary database session alive.
      await save();
    }
  }
});
