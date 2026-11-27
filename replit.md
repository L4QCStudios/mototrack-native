# Redline

Ride telemetry & crew for motorcyclists — an Expo mobile rebuild of the supplied Redline export specification.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — API server command; use its managed workflow to supply the port
- Use the managed `artifacts/redline: expo` workflow for mobile previews.
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/scripts run seed:redline` — insert labelled development examples (never run in production)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Expo Router, React Native, TypeScript
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/redline/` — mobile routes, shared UI, GPS recorder, account flows.
- `artifacts/api-server/src/routes/redline.ts` — audience-filtered reads, protected writes, aggregates, weather, crossed riders, photos.
- `artifacts/api-server/src/lib/redline-models.ts` — input validation and entity allowlist.
- `lib/db/src/schema/redline.ts` — entity tables and durable media storage.
- `lib/api-spec/openapi.yaml` — API source of truth; regenerate shared clients after changes.
- `docs/REBUILD_NOTES.md` — scope, setup, deviations, and verification boundaries.

## Architecture decisions

- The detailed export specification governed the original rebuild. Later requests add ride privacy, monthly limits/placeholder ads, and road discovery with badges. Never wire real payments or ad networks without the user's request.
- The latest requested output is native mobile, overriding the older web-stack request.
- Use provider-managed authentication; never create a shared hardcoded test password.
- Development examples are public sample content, never the signed-in rider's own history. Production is not automatically seeded.
- Photos remain in the existing Postgres storage. Uploads are private drafts until referenced, then follow the most restrictive linked ride audience; public references cannot bypass a private ride.

## Product

Foreground ride telemetry; garage and service watch; crew, cheers, comments, group rides, monthly statistics, profile and accent settings. Main tabs: Home, Feed, Record, Events, Garage. Roads and discovery are deferred to a later phase.

## User preferences

Follow EXPORT_SPEC over conflicting older instructions. Preserve the dark instrument-cluster visual identity, lime accent, supportive copy, and "cheers" terminology.

## Gotchas

- Ride reads, coordinates, reactions, counts, aggregates and photos enforce Public/Crew/Private access on the server. Existing rides retain Public; new recordings default to Crew. Browser API calls stay same-origin for session cookies; native clients use session tokens.
- Allowances use UTC calendar months and `created_date` (not ride_date). Only live rides with `distance_mi >= 0.5` and `counts_toward_limit=true` use a slot. Never use `ride_type` for allowance logic.
- The user row serializes allowance checks, saves, distance edits, soft deletes and simulated rewards. Start checks reserve nothing; save rechecks and preserves the client recording on a quota conflict. Reward completions have durable owner-scoped idempotency keys across month resets.
- Active Pro requires a future expiry, not just a Pro label. Entitlements are server-owned; the upgrade button is non-purchasing. Rewarded ads are explicitly simulated; real ad verification is not implemented.
- Recordings retain raw distance and seconds/60 for threshold decisions. Auto-discard requires all three: under 0.5 mi, under 60 seconds, and under 10 points. Ride deletion is soft; never change the bonus counter to implement a refund.
- Shared allowance state suppresses all ads while recording or paused. It refreshes on identity/foreground, at month/expiry boundaries, and every 15 seconds in foreground; post-save interstitials are limited to one per app session.
- Current phase explicitly excludes road browsing, discovery maps and related badges. Events replaces the Roads tab on both native and classic navigation; do not restore Roads without a new request.
- Roads/discovery routes redirect to Events without mounting inactive feature components. Recording has no road-library picker. Discovery API routes return 404 and saves do not enqueue or run road matching. Existing roads, rides and earned discovery data are retained, not deleted.
- `docs/ROAD_DISCOVERY.md` documents the inactive later-phase implementation and its source policies; it is not current product scope.
- `pnpm --filter @workspace/scripts run test:rides` covers discovery, privacy and monthly allowance regressions using isolated fixture-owned records.
- Publish manages production schema updates; do not add startup DDL or deployment migration scripts.
- Clerk is provisioned automatically. Mobile uses bearer tokens; all writes derive ownership from the verified session.
- Keep the validation generator's `indexFiles: false`; wildcard model and operation exports have conflicting names.
- Native ride capture supports background location in an installed build with the required permissions; Browser/Expo Go remain foreground-only and pause on app backgrounding. Force-quit/OS termination is not guaranteed. Native locked-screen behavior still requires physical-device verification; see `docs/BACKGROUND_RECORDING.md`.
- Recording is shared above navigation and journaled per owner; pauses/sign-out stop capture, recovery never starts GPS automatically, and the original save key/payload survive reloads. `pnpm --filter @workspace/scripts run test:recorder` covers the durable recorder state machine.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
