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
- `artifacts/api-server/src/routes/redline.ts` — public reads, protected writes, aggregates, weather, crossed riders, photos.
- `artifacts/api-server/src/lib/redline-models.ts` — input validation and entity allowlist.
- `lib/db/src/schema/redline.ts` — entity tables and durable media storage.
- `lib/api-spec/openapi.yaml` — API source of truth; regenerate shared clients after changes.
- `docs/REBUILD_NOTES.md` — scope, setup, deviations, and verification boundaries.

## Architecture decisions

- The detailed export specification wins over the older prompt: no subscriptions, payments, five-ride limit, or credit refunds.
- The latest requested output is native mobile, overriding the older web-stack request.
- Use provider-managed authentication; never create a shared hardcoded test password.
- Development examples are public sample content, never the signed-in rider's own history. Production is not automatically seeded.
- Photos are public, as in the export. The first build stores small validated image bytes in Postgres to avoid ephemeral filesystem URLs.

## Product

Foreground ride telemetry; shared roads and ratings; garage and service watch; crew, cheers, comments, group rides, monthly statistics, profile and accent settings.

## User preferences

Follow EXPORT_SPEC over conflicting older instructions. Preserve the dark instrument-cluster visual identity, lime accent, supportive copy, and "cheers" terminology.

## Gotchas

- Data reads are public except friendships. GPS route points remain public in the original model; only the crossed-riders computation is owner-protected.
- Publish manages production schema updates; do not add startup DDL or deployment migration scripts.
- Clerk is provisioned automatically. Mobile uses bearer tokens; all writes derive ownership from the verified session.
- Keep the validation generator's `indexFiles: false`; wildcard model and operation exports have conflicting names.
- Native GPS requires device location permission and foreground execution. No background-location claim.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
