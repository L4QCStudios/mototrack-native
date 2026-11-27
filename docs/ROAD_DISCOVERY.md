# Personal road discovery

> **Deferred from the current phase.** The user replaced Roads with an Events tab
> and requested no road browsing/discovery experience for now. Old road/discovery
> links redirect to Events; profile badges and recording road selection are
> removed, discovery API routes return 404, and saves no longer enqueue matching.
> Existing data and the inactive implementation remain intact for a possible
> future phase. The documentation below describes that inactive implementation,
> not a currently available feature.

## Rider behavior

Open **Roads → Road discovery**, or the additive Home shortcut. Existing five tabs,
Roads browsing, garage, recording, sharing and allowance features remain intact.
This is a geographic street map for exploration while stopped, not navigation.

The map requests foreground device location. Permission denial, unavailable GPS,
offline/provider failures and empty coverage have explicit guidance. Riders can
enter latitude/longitude instead, or use their own latest usable recorded area.
There is no invented default location. Zoom/pan operates on loaded data; the
directional area controls request another bounded area.

After saving a ride, a separate matching job processes its recorded GPS. The ride
is committed and returned before any provider call. Pending/error messages mean
**retry matching, not save the ride again**. A bounded worker processes at most two
jobs and four areas per job per invocation. Longer rides/history remain visibly
pending, with Continue processing. Backfill queues at most twenty existing rides
per action; import again if additional history remains.

Only a rider's own non-deleted, non-demo, usable `route_points` are eligible.
Decorative normalized traces and curated road cards are never travel evidence.
Historical rides without trustworthy GPS cannot be retroactively manufactured.

Discovery is personal: nobody else, including crew, can request the owner's
discovery geometry, source ride jobs, or last GPS center. Public rider profiles
expose only aggregate miles/points, badge thresholds and earned badges/dates.
Earned progress survives soft deletion; deleted ride details remain inaccessible.
Achievements never grant ride allowance credits or change subscription status.

## Geographic sources and license

Map and matching geometry comes from **OpenStreetMap highway ways**, not seeded
roads. The renderer uses a local equirectangular geographic projection with
longitude scaled by latitude; north, true city-scale distances, road names and a
scale bar are shown. It works with the installed `react-native-svg` in web preview
and Expo without a native map key or an additional map SDK.

Map data: **© OpenStreetMap contributors**, **ODbL**.
Attribution and a link to https://www.openstreetmap.org/copyright are visible
adjacent to the map. Cached OSM geometry remains ODbL data.

Provider selection:
- Regional Overpass: https://ovp.dresel.systems/ — worldwide continent extracts;
  provider permits no-key use, up to four parallel queries, requests identifying
  the app. Redline serializes provider access across API processes.
- Global/border-area source: https://overpass.private.coffee/api/interpreter —
  permits use in projects; large-scale use requires advance discussion.
- Policies/coverage: https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
- OSM attribution guidance: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines

These are shared, best-effort public services, not a production SLA. Global/border
coverage depends on their availability. Only a Denver-area network query was
verified live during implementation. Before a large rollout, arrange appropriate
dedicated/commercial capacity and recheck current policies. The main FOSSGIS public
Overpass service was deliberately **not** chosen for regular application traffic:
https://dev.overpass-api.de/overpass-doc/en/preface/commons.html

Requests use a fixed 0.01-degree tile plus small geographic overlap, road-only
filters, an identifying User-Agent, a 12-second query budget, an 18-second client
timeout, a 4 MiB response limit and a 12,000-microsegment result cap. Queries send
only a bounded public area, never a rider ID, ride ID or recorded route sequence.
Tiles cache for thirty days; stale cached geometry remains usable with an explicit
notice on provider failure. Failed requests are negatively cached for a minute.
There is no blind retry loop or rotation to evade a provider's rate limit.

## Matching, uniqueness and scoring

Canonical undirected OSM node pairs are divided into roughly 25-meter-or-shorter
microsegments. Their IDs survive way renumbering, splitting and reverse travel.
Lengths are calculated from real coordinate geometry and stored as floating-point
meters, not rounded display miles. An owner/segment unique key makes processing
idempotent across rides, retries and concurrent requests.

Matching is deliberately conservative:
- Require valid geographic coordinates and epoch timestamps, reasonably timed
  consecutive fixes, a plausible speed, and a continuous directionally consistent
  run of at least 15 meters. Missing/old GPS accuracy is treated conservatively.
- Reject reported accuracy worse than 20 meters, implausible jumps, long gaps,
  isolated fixes, normalized fake coordinates/timestamps, and short stationary
  reversals.
- Project dense samples of valid GPS links onto actual road microsegments using
  a spatial index; require proximity and heading alignment.
- If another unrelated parallel road is plausibly close within GPS uncertainty,
  skip rather than guess. Require near-complete continuous coverage of a
  microsegment before awarding it; visiting a small part of a long road is not
  enough to unlock its entire length.
- When OSM node edits produce new IDs, narrowly coincident historical centerlines
  are compared geometrically. Only genuinely uncovered length is credited.
  Zero-additional-length aliases can still display as discovered, and an owner
  sees previously discovered pavement after resegmentation. Separate nearby
  centerlines are not merged by a broad snapping buffer.

This can under-credit slow, sparse, noisy or ambiguous recordings. It is not a
fraud-proof anti-spoofing system or a claim that every GPS fix is exact. Prefer
uncredited uncertainty over falsely discovering a parallel street. OSM completeness,
accuracy and changes remain external dependencies.

Defaults are centralized in `artifacts/api-server/src/lib/discovery-geometry.ts`:
- 1609.344 meters per mile
- 100 points per unique mile, flooring **once on the total**, not each segment
- Badges at 1, 10, 25, 50 and 100 unique miles
- Badge comparisons use unrounded lengths; earned badge rows are unique per owner

No schema is changed at runtime. New tables use the existing Drizzle development
push and managed publish schema flow; the existing post-merge setup applies them.

## Verification

- Existing 25 privacy/allowance checks passed alongside the original discovery
  suite. The expanded discovery suite now has 11 passing checks, including real
  OSM-coordinate alignment, reverse/repeat deduplication, partial-road credit,
  noise/parallel rejection, exact badge boundaries, geometry resegmentation,
  concurrent retries, provider outages, private/crew isolation, idempotent own
  history import, badge persistence, soft deletion, and explicitly stale cache.
- Tests create and clean up only fixture-owned records and confirm existing rides
  are unchanged. Synthetic threshold adjustments are isolated scoring fixtures,
  never rider-facing discoveries or seeded progress.
- Full workspace TypeScript checks passed; the final backend-only overlap changes
  also passed the API TypeScript check. Generated clients follow OpenAPI.
- A live permitted-provider request returned 3,811 real road microsegments for a
  bounded Denver area. API starts cleanly, public bootstrap returns 200, anonymous
  personal-discovery access returns 401.
- At 402×874 the new guest discovery screen renders. The first cold Metro capture
  was blank before startup settled; the warmed capture rendered with no application
  exception. This is not a signed-in browser-map or device-interaction test.
- No new native export, physical-device map interaction, GPS-permission exercise,
  battery/performance study or multi-region provider availability sweep is claimed.
  These remain release-verification boundaries, not hidden successful checks.

Commands:
```
pnpm --filter @workspace/scripts run test:discovery
pnpm --filter @workspace/scripts run test:rides
pnpm run typecheck
```
