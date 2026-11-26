# Redline rebuild

## Source and scope

The two attachments contain a rebuild request and a detailed export specification, but not the original source tree. This project reconstructs the described app rather than copying unavailable source files. The detailed specification takes precedence; the current requested output is Expo mobile.

The spec explicitly excludes payments, RevenueCat, a five-ride quota, GPX import, manual ride entry, road/event editing, event detail pages, background GPS, real map tiles, push notifications, and AI. These must not be claimed as restored original features.

## Project areas

- `artifacts/redline/app/`: home, feed, recorder, roads, garage, ride and road details, events, stats, crew, rider profiles, profile/settings, and account routes.
- `artifacts/redline/components/`, `hooks/`, and `lib/`: reusable native UI, foreground location recording, and app data.
- `artifacts/api-server/src/routes/redline.ts`: database-backed entity endpoints, ownership checks, crew access, atomic road ratings, media upload, weather, and crossed-rider matching.
- `lib/db/src/schema/redline.ts`: all ten export entities, application user bridge, and persistent public media.
- `lib/api-spec/openapi.yaml`: generated client contract.
- `scripts/src/seed-redline.ts`: development-only public examples.

## Services and configuration

Clerk authentication and the project PostgreSQL database were provisioned for this build. Their keys and database connection are injected by the platform, not committed in a `.env` file.

Server configuration names:
- `DATABASE_URL`
- `CLERK_SECRET_KEY`
- `CLERK_PUBLISHABLE_KEY`

Mobile configuration:
- `EXPO_PUBLIC_DOMAIN`: API host injected by the existing startup/build flow.
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`: forwarded from the provisioned publishable key.
- `EXPO_PUBLIC_CLERK_PROXY_URL`: production proxy when present.

You do not need Supabase, Stripe, or RevenueCat keys for this specification. Open-Meteo and QR rendering are keyless. No actual secrets are stored in source.

Use the Auth pane for supported Google sign-in configuration and branding. Provider configuration determines which methods are available. SMS-based MFA is not supported by the managed provider; do not mistake it for implemented functionality. No shared test account password is built into the app.

## Data and permission behavior

All entity fields use the exported names (`distance_mi`, `duration_min`, and so on). Writes require a verified provider session. Server-side ownership guards implement the export permissions; records are never assigned to a client-supplied owner. Friendship reads and updates are limited to the parties or an administrator. Only a recipient accepts a crew request.

Public read access matches the export, including ride coordinates. The crossed-riders endpoint separately requires ownership, samples up to 220 points, and compares a 0.06-mile distance within 15 minutes on the same ride date.

Small JPEG, PNG, and WebP uploads are saved durably in the database and served publicly at stable relative URLs. Mobile renderers resolve those URLs against the current API host, so development URLs are not saved into records. Uploads are limited to 8 MB with MIME/signature checks, a deliberate safety improvement over unvalidated unlimited uploads.

Road-rating counters update transactionally. Crew requests serialize both directions to avoid duplicates. The server enforces unique rider profiles, cheer edges, and RSVPs. Group-ride organisers receive a real user ID rather than preserving the original empty-ID bug.

Development examples are visibly marked sample content. They do not create authenticated accounts, private history, completed trips, or simulated GPS for the current user. Production databases are not automatically seeded.

## Running and publishing

Use the configured API and Redline mobile workflows. Apply development schema edits with `pnpm --filter @workspace/db run push`. Publishing handles managed production schema changes; there is no startup migration.

Before store release, complete real-device sign-in, permission, photo, camera, and GPS validation. A browser screenshot or JavaScript export does not prove native permissions, email delivery, OAuth callbacks, background operation, or App Store approval. Nothing is automatically published by building the project.

## Verification performed

- Full workspace TypeScript check passed.
- A frozen pnpm install passed after matching the installed Expo SDK's expected React Native, Metro, browser, and safe-area package versions.
- iOS and Android JavaScript exports passed after the final code and dependency changes. These are not signed native builds.
- Public bootstrap data, weather conditions, and grouped distance totals returned successful API responses.
- An unauthenticated ride-create request returned 401 rather than saving.
- Both API and Expo workflows started; the final startup logs had no runtime errors.
- The initial browser capture showed a blank navigation scene. Explicit scene/list sizing and a dark navigation theme were subsequently added, and the obsolete native-tabs import was corrected. The post-fix screen was not visually re-captured.
- Signed-in UI, email/OAuth delivery, real-device camera/photos, foreground GPS accuracy, and multi-account end-to-end flows were not verified.
