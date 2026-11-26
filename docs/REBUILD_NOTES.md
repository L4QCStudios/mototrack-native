# Redline rebuild

## Source and scope

The two attachments contain a rebuild request and a detailed export specification, but not the original source tree. This project reconstructs the described app rather than copying unavailable source files. The detailed specification takes precedence; the current requested output is Expo mobile.

The original reproduction spec excluded payments, RevenueCat, a five-ride quota, GPX import, manual ride entry, road/event editing, event detail pages, background GPS, real map tiles, push notifications, and AI. These must not be claimed as restored original features. Subsequent user requests explicitly add ride privacy, monthly allowances/placeholder ads, and road exploration; only privacy and connection work is part of this change.

## Project areas

- `artifacts/redline/app/`: home, feed, recorder, roads, garage, ride and road details, events, stats, crew, rider profiles, profile/settings, and account routes.
- `artifacts/redline/components/`, `hooks/`, and `lib/`: reusable native UI, foreground location recording, and app data.
- `artifacts/api-server/src/routes/redline.ts`: database-backed entity endpoints, ownership checks, crew access, atomic road ratings, media upload, weather, and crossed-rider matching.
- `lib/db/src/schema/redline.ts`: all ten export entities, application user bridge, and persistent media.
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

Existing rides retain public visibility. New API ride creates default to Crew; the save form explicitly offers Public, Crew, and Private. Public rides are readable by everyone, Crew rides by their owner and accepted crew, and Private rides only by their owner. Pending relationships do not grant access. The same policy filters bootstrap, list/detail, counts, aggregates, comments, and cheers. The crossed-riders endpoint separately requires ownership and only considers other rides accessible to the viewer; it samples up to 220 points and compares a 0.06-mile distance within 15 minutes on the same ride date.

Small JPEG, PNG, and WebP uploads remain in the existing database storage, with stable relative URLs and an 8 MB MIME/signature-checked limit. Uploads are owner-only while unattached. Referenced photos follow their ride's audience on every request; a photo reused across rides inherits the most restrictive linked audience, even if also referenced by a public profile or road. New references to another rider's internal upload are rejected. Owners can always view their own uploaded media. Responses use private/no-store caching, and native image requests include session authorization without caching protected images. External image URLs remain externally hosted public content; visibility cannot retract previously downloaded copies or historic public caches.

Browser requests now stay on the current Expo hostname, where API paths already route before Metro. Browser sessions therefore use their same-origin Clerk cookies. Native clients use the injected API domain and session bearer tokens. The navigation waits for auth readiness and native token registration; changing account cancels and clears previous-account queries. Actual network, session, permission, server, and unexpected-response errors have distinct messages rather than all appearing as “Signal lost.”

Feed audience selection is stored per rider. Online views refresh on foreground/focus and at a finite interval so other-session changes are picked up; the server re-evaluates crew access immediately on every request. Recorded rides can be saved only after Finish. An owner-scoped recording idempotency key prevents duplicate records when a save commits but its response is lost; retries retain the form and GPS track until a successful response. Discard requires confirmation.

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
- The initial browser capture showed a blank navigation scene; later browser checks and a fresh feed screenshot confirmed the layout fixes now render content.
- Email/OAuth delivery, real-device camera/photos, foreground GPS accuracy, and full account/GPS release validation remain outside the sharing verification below.

### Ride-sharing verification

- Development schema push preserved existing rides; legacy default is public and new API default is crew.
- Full workspace TypeScript checks and iOS/Android JavaScript exports passed after the sharing changes.
- `pnpm --filter @workspace/scripts run test:ride-sharing` runs the isolated HTTP authorization suite against uniquely owned temporary fixtures and removes only those fixtures. It verifies owner/accepted crew/pending crew/stranger/guest behavior across bootstrap, lists, details, counts, aggregates, reactions, protected photos, crew removal, visibility edits, crossed riders, and concurrent idempotent save retries.
- The fixture authentication shim exists only in the test harness; the actual application always uses Clerk middleware.
- Browser checks confirmed the public Expo-host feed loads without “Signal lost.” Programmatic Clerk sign-in established its session on the main development hostname, so the signed-in journey used that hostname serving the same app: Start/Finish, failed-save form/track retention, successful retry with one saved ride, owner Public/Private updates, persisted feed filter, guest public access and guest denial after switching to Private. Test rides were cleaned up.
- The browser's forwarded fault-injection request received 401 and therefore did not simulate a committed save whose response was lost. Retry safety for an already committed recording is covered by the concurrent HTTP idempotency regression; this exact browser fault case is not claimed as verified.
- Physical/native runtime behavior remains unverified; native JavaScript bundle exports are not device tests. No deployment or authentication-provider settings were changed.
