# Redline rebuild

## Saved-ride privacy on multiple devices

Ride responses provide an opaque, server-owned `visibility_revision` to the
owner and authorized administrators. A Ride PATCH containing `visibility` must
send the `expected_visibility_revision` that the editor rendered. Missing
preconditions return 428, malformed ones 400, and stale ones 409. Authorization
is checked first; the revision is rechecked under the owner/ride write locks.

Every effective audience transition rotates the revision, including a change
back to a previous audience and a screening downgrade to Private. Unrelated
metadata edits do not rotate it. Client-supplied read-only revisions are ignored.
Other viewers receive no revision or additional raw-route access. Ride credits,
statistics and deletion rules are unchanged.

The existing editor blocks choices after an uncertain save or missing revision.
Refresh reads the saved audience; the next choice must be explicit. Neither the
editor nor the shared write hook rebases an old selection onto a newer cache
revision or automatically retries a PATCH. Older clients must load the updated
app to edit an audience; missing preconditions never bypass protection.

The additive column uses the normal development schema and post-merge workflows.
Managed production schema changes remain part of Publish, never app startup.
`test:rides` covers independent clients, stale Crew/Public/Private choices, ABA,
simultaneous owner-lock contention, authorization, credits and fixture cleanup.

## Owner-only shared-card preview

Saved-ride owners can open **Preview shared view** and inspect Public, Crew or
Private without saving that choice. The new
`POST /api/redline/rides/:rideId/share-preview` accepts only an audience and
returns a purpose-specific, non-cacheable DTO. Ownership is required even for
administrators; no arbitrary viewer ID, publication flag, public preview link or
temporary visibility update is supported.

The server reads one repeatable, read-only snapshot and uses the same shared
route projection as normal non-owner detail reads. It omits raw samples, exact
ride timestamps, owner-only labels and privacy-zone centres, and applies all
route zones before returning bounded display geometry. Fully hidden routes stay
empty instead of falling back to the owner's route.

Crew means an accepted, unblocked friend without extra relationships to other
owners. Public respects adult eligibility. Account restrictions and held
content return a blocked state; an available hypothetical card is not approval
to publish. Photos and avatars follow the same most-restrictive-linked-ride
policy without the owner's media bypass. Only the original card's primary photo
is previewed when eligible, not a substituted gallery photo.

The sheet has no publishing, cheer or comment actions. Closing it or switching
accounts/rides discards its state and cancels pending requests; late responses
cannot restore an old preview. Copy follows the existing 35-language catalogs.
Compiled UI and disposable-fixture API regressions are included in `test:rides`.
Signed-in rendering on physical phones remains unverified.

Photo audience checks are not photo metadata removal. Existing media storage
serves original upload bytes, and externally hosted photos have their host's
access behavior. The preview warns that photos may reveal locations outside map
zone protection. Do not claim that this feature removes EXIF/location metadata
or revokes already downloaded copies.

## Source and scope

The two attachments contain a rebuild request and a detailed export specification, but not the original source tree. This project reconstructs the described app rather than copying unavailable source files. The detailed specification takes precedence; the current requested output is Expo mobile.

The original reproduction spec excluded payments, RevenueCat, a five-ride quota, GPX import, manual ride entry, road/event editing, event detail pages, background GPS, real map tiles, push notifications, and AI. These must not be claimed as restored original features. Subsequent user requests explicitly add ride privacy, monthly allowances/placeholder ads, and road exploration. Privacy and monthly allowance systems are now added; road exploration remains separately planned.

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

## Monthly allowance and placeholder ads

### Rules and storage

- Existing users receive Free/None subscription defaults, nullable Pro expiry, zero bonus and a reset-month marker. Existing ride rows receive `counts_toward_limit=true` and `is_deleted=false` without changing their history or visibility. No users or existing rides are deleted by the schema change.
- Use the existing `distance_mi` and `created_date`; do not add duplicate distance/creation fields. Usage counts `distance_mi >= 0.5`, counted, non-deleted records within **[first day 00:00 UTC, next first day 00:00 UTC)**. Recorded ride dates and ride types have no influence.
- A new completion ledger is necessary for durable simulated reward idempotency. Its owner/key uniqueness survives monthly bonus resets, so replaying an old completed reward cannot grant a new month's bonus. No generic entity endpoint exposes this ledger or subscription mutations.
- One user-row transaction lock covers usage/reset checks, saves, qualifying metric edits, deletions and rewards. Starts check authoritatively but reserve no credit; abandoned recordings spend nothing. Saves recheck capacity. Concurrent last-slot saves cannot exceed the limit; a blocked save retains its route for a bonus-and-retry. Already committed save retries return their original ride even at capacity; deleted recordings cannot be replayed into view.
- Bonus resets on app-open/bootstrap and authoritative usage/reward checks. Base usage resets only by the calendar filter, never by deleting rides. The server samples time after obtaining the lock and timestamps new rides consistently with that quota snapshot.
- Active Pro means `subscription_status=pro` **and** non-null future `pro_expires_at`. Null/expired Pro behaves as Free. No normal profile mutation or Pro placeholder can assign entitlements.
- On Finish, the client discards only when distance <0.5 mi **and** duration <60 seconds **and** fewer than 10 points. The server enforces the same rule if reached directly. Otherwise short rides save without counting. Raw distance and `seconds / 60` preserve exact threshold classification.
- Delete Ride sets `is_deleted=true`; every normal ride/related reaction read and aggregate excludes deleted records. Repeated deletion cannot grant another credit. Usage drops only for a qualifying ride in the current UTC month, and no deletion changes earned bonuses. Protected ride photos cease being publicly readable after deletion; upload owners retain draft-media access under the existing privacy policy.

### User experience and placeholders

- My rides retains its existing content and gains a server usage counter with a UTC month label. Cards below 0.5 miles get the requested non-counting badge.
- Shared state refreshes on account changes/foreground, every 15 seconds in foreground, and at server-clock month/expiry boundaries. Unknown usage hides ads and fails start checks closed with retry feedback rather than silently granting a ride.
- Home and Feed have at most one bottom banner each for confirmed Free riders; no banner is added to Record. All ad placeholders, including rewarded presentations and interstitials, are suppressed while recording or paused.
- `/upgrade` is additive. The annual Pro button explicitly states that payments are not live, nothing was charged and no access was granted. The requested “forever” promise conflicts with annual expiration; the truthful copy is **“No ads while Pro is active.”**
- Rewarded ads are explicitly simulated: Watch opens a placeholder, Cancel grants nothing, Complete atomically grants one bonus with one key per presentation. Double taps and uncertain-response retries cannot grant twice. This is not real AdMob verification; replace the simulation boundary with trusted provider verification before enabling real ads.
- A Free rider's first successful save in a running app session may show the single interstitial placeholder. Failed saves, discarded rides, Start, active Pro, recording and paused states cannot show it. A failed ad eligibility refresh never turns a committed save into an apparent save failure.

### Verification

- `pnpm --filter @workspace/scripts run test:rides`: 25 passing privacy/allowance tests. The allowance suite covers additive defaults, every counting predicate, 5/5 blocking, 0.3-mile non-counting saves outside the discard combination, exact thresholds, soft-delete 5/5→4/5, retained rows, related read/media denial, active/expired/null-expiry Pro, concurrent last-slot saves, committed save replay, concurrent rewarded completion, blocked-save reward/retry, UTC boundaries, bonus reset, old reward replay, and untrusted entitlement/flag changes.
- Full workspace TypeScript checks pass. API workflow restarted cleanly after the server changes. A fresh guest upgrade screenshot confirms the provider and new route render without live-reload errors.
- One signed-in browser journey on the main development hostname passed at 402×874: 5/5 blocking, non-purchasing Pro CTA, cancelled reward granting nothing, one completed simulation granting +1, 0.69-mile save, once-session interstitial, soft-delete refund, 0.28-mile/11-point non-counting save, quick-recording discard, no ads while paused on other tabs, live Pro activation and expiry without reloading. Long CTA labels fit the viewport. Existing other riders' three rides were untouched. A rapid second completion tap targeted an already-closed modal; the duplicate-key server behavior is separately covered by the concurrent HTTP test.
- An earlier-month reward replay now explicitly reports its original completion month; it cannot claim a new current-month bonus in the UI. This narrow boundary case was confirmed with the HTTP regression and typecheck, not a second browser run.
- Native export verification did not finish: a parallel iOS/Android export interrupted the development servers, which were restored; a bounded single-worker retry then exceeded the 120-second check budget without an error diagnostic or finished bundles. Native exports are **not** claimed to pass for this change. Browser checks recovered on the same session and passed. Real-device GPS, camera, and native runtime behavior remain unverified and are part of the separate release audit.

## Added road discovery and achievements

Road discovery is now an additive map section accessible from Home and Roads, with
real OSM geographic street geometry, foreground location/manual fallback, private
post-save processing, idempotent own-history backfill, progress and profile badges.
Existing tabs and Roads browsing were not replaced. Defaults are 100 points per
unique mile and badges at 1/10/25/50/100 miles; earned discoveries survive ride
deletion but never grant ride credits. Matching outages leave the ride committed
with pending/retry status. No live billing or ad SDK was added.

See [ROAD_DISCOVERY.md](ROAD_DISCOVERY.md) for data sources, ODbL attribution,
conservative GPS matching, uniqueness through OSM node edits, processing limits,
privacy rules, passing checks and native/signed-in verification boundaries.

## Current scope: Events replaces Roads

The user subsequently deferred the entire Roads/discovery feature to a later
phase. Events now occupies its bottom-tab position on both native and classic
navigation, retaining the existing event list, planning sheet and RSVP behavior.
The `/events` path is unchanged, but now resolves directly to the tab screen.

Roads and discovery deep links redirect to Events without mounting feature code.
Discovery entry points, owner/public badges, ride discovery status, and the
recording road-library picker are removed from the active experience. Ordinary
ride recording, visibility, weather/road-condition notes and historical ride
details are retained. The server rejects discovery requests and no longer
enqueues or starts matching on save. No existing road, ride, event or discovery
data was deleted; inactive implementations are retained for the later phase.

Verification: mobile/API TypeScript checks and all 37 automated checks passed,
including a new regression asserting discovery endpoints are unavailable and
saves create no matching jobs. The Events implementation matches the previous
screen apart from replacing its stack back header with the main tab header.
The warmed 402×874 preview displays Events selected among exactly five visible
tabs, with the existing event list and planning/RSVP controls. No new native
device or signed-in interaction test was claimed for this navigation change.
