# Personal statistics performance

## Repeatable checks

From the repository root:

```sh
pnpm --filter @workspace/scripts run test:stats
pnpm --filter @workspace/scripts run test:stats-performance
```

The first command runs the existing 1,218-ride correctness fixture, calendar
definitions and compiled statistics UI checks. The route correctness fixture is
also explicitly compiled by `test:rides`, rather than relying on old generated
bundles.

The performance command requires the development PostgreSQL connection and
builds the current code into ignored `generated-artifacts/stats-performance/`.
It tests the actual `personalStats` function and GET `/api/redline/stats` handler
with a local, test-only authenticated-request harness. No running app, real
provider account or real rider is used.

## Isolation and workload

The benchmark creates session-temporary `rides`, `redline_users` and
`deleted_accounts` tables from **structure only**, including existing indexes.
It confirms their relation IDs belong to its own temporary schema before
inserting generated fixtures. The test worker's pool is directed to that one
session; the running server's pool is not changed. All benchmark queries use
those temporary tables, never public rider rows. Analysis is temporary-table
only. Rollback/connection teardown removes everything, including on assertion
failure; it does not create persistent benchmark schemas, backups or migrations.

Workloads include:

- 1,000 and 50,000 live rides spanning 600 months and 201 seasons, all three
  audiences, five ride types and 1,000 excluded deleted rides.
- 500,000 additional rides belonging to 25 unrelated fixture accounts.
- Approximately 198.8 MB of logical route/photo JSON and array payloads, added
  to 500 target rides while leaving their metrics unchanged.
- Empty/other accounts, unauthenticated requests, and ignored caller-supplied
  account selectors.

Three samples per scenario record SQL round-trip, full aggregation and actual
HTTP latency; raw response bytes and `EXPLAIN (ANALYZE, BUFFERS, VERBOSE,
FORMAT JSON)` plans are saved in `results.json`. Large payloads never become
response fields. The suite checks:

- Month/season counts, paired-time averages and unchanged HTTP/direct DTOs.
- No route/photo columns in plan projections.
- No full eligible-history scan repeated for every returned month.
- A costed owner-index path once unrelated rows dominate; no forced scan settings.
- Identical response bytes after adding unrelated history or large payloads.
- Generous regression ceilings: median SQL under 2 seconds, HTTP under 3 seconds,
  response under 750 KB, and noise-tolerant relative latency bounds.

These are local warm-fixture regression limits, not production capacity or
worldwide network guarantees. The test is intentionally opt-in rather than part
of the small service-free controls CI job.

## Measured result, 2026-12-02

| Fixture | Median SQL | Median HTTP | Response bytes |
| --- | ---: | ---: | ---: |
| Previous query, 50,000 rides | 2,514 ms | 2,549 ms | 331,314 |
| Optimized query, 50,000 rides | 129 ms | 139 ms | 331,314 |
| Plus 500,000 unrelated rides | 136 ms | 143 ms | 331,314 |
| Plus large route/photo payloads | 133 ms | 162 ms | 331,314 |

The previous correlated type breakdown scanned the materialized history 600
times. Aggregating types once and joining the per-month JSON removed that
repetition; each of the three eligible-history consumers then scanned once.
The 50,000-ride SQL median improved about 19.5 times in this run without changing
the response. Existing owner-leading indexes handled selective access, so no
new index or database schema change was justified or added.

Before/after reports are ignored generated evidence, not committed rider data.
Run the commands again to compare another environment. Physical phones,
background recording, real sign-in and app-store readiness remain separate
release checks.
