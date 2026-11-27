# Saved maps and private ride connections

This extends MotoTrack; it is not a replacement app or Roads discovery.

## Implemented behavior

- iOS uses the default Apple map; Android uses Google Maps. Live recording,
  individual rides and Solo/Group/Event feed previews use the actual saved route,
  with segment gaps, a teal route, green start and chalk finish. The live map
  follows the rider until panned; Recenter restores following. SDK attribution
  stays visible. Web honestly shows a route outline, not a pretend geographic map.
- The recorder retains native timestamps, coordinates, accuracy, speed and
  heading when supplied. Unknown accuracy or accuracy over 50m does not
  contribute. Automatic matching requires known accuracy at most 50m.
- Existing background capture remains an installed-native-app capability.
  Permission explanations precede OS prompts. Browser/Expo Go background capture
  and tracking after force-quit are **not** promised.
- Finished rides enter a durable, owner-scoped queue before the recording draft
  is cleared. Multiple saves, process recovery, 1,000-point upload chunks, stable
  finalization keys and visible retry/action-needed states prevent silent loss.
  GPS is never streamed to the server during an active recording. Sync resumes
  in the foreground when connectivity permits; this is not an unlimited OS
  background-upload service. Starting a new recording still checks the existing
  server allowance; this does not add offline recording starts.
- A delayed save that exceeds its existing allowance stays on the device for
  explicit retry after the rider resolves the limit. It does not spend twice,
  bypass the limit or discard its GPS. Device-storage failures are not acknowledged
  as a successful local save.
- Privacy settings provide default-ON group suggestions, default-OFF passed-rider
  discovery, an explained first-use choice and editable 200–500m zones.
  A valid private birth date establishes server-calculated adult eligibility.
  Unknown-age and under-18 accounts are excluded from automatic matching.
- A follow does not become crew. A group invitation, RSVP or confirmation never
  grants private/crew route access. Explicit invitations and existing accepted
  crew remain distinct from automatic adult-only discovery.
- Publicly shared geometry is simplified, quantized and trimmed against the
  owner's **current** zones. New shortcut edges are checked again after
  simplification. Hidden regions create gaps; no straight connector is drawn
  through them. Other riders receive no raw point timestamps, accuracy, speed
  or heading and no other rider's start/end address labels.
- Block/report controls, private encounter history, Follow and profile links
  work through server authorization. Blocks operate in both directions.
  Reports are stored for review; a moderator review interface is not included.
- Two confirmations activate a detected group. Until then, suggestions name the
  consenting peer, but shared member lists contain only confirmed members.
  Private rides cannot expose their presence through a group suggestion.
  Manual groups instead use explicit 24-hour invite codes and locally rendered
  QR images; the code is not sent to a third-party QR generator.
- Existing Events/RSVPs gain cover images, invite/deep links, timezone-aware start
  and end windows, validation on create **and edit**, manual save association and
  RSVP/time-overlap suggestions. Combined routes and statistics are filtered
  to the current viewer; RSVP alone never reveals a private ride.
- Solo, Group and Event feed compositions are deduplicated. Shared statistics
  use GPS-derived eligible distances/durations, not client billing figures.
  `/design-system` aliases the existing styleguide and includes the new examples.

## Credits and battery policy are unchanged

**Credit qualification is still the existing >=0.5-mile rule**, alongside all
existing short-discard, free/Pro, monthly reset, reward, refund and save-replay
rules. Social eligibility is separate: GPS-derived distance >=0.5 miles,
active duration >=120 seconds and average >=5mph.

Native location requests retain the existing high-accuracy policy, 2-second
Android updates, 5m movement requests and deferred delivery window. One-second
positions exist only as bounded server interpolation, not 1Hz phone GPS requests.
Foreground-only UI clocks, hidden/headless snapshot suppression and background
poll suppression remain. Reconnect/foreground events drive upload and deletion
checks; no continuous location watcher is added to maps or social screens.

No battery percentage, device runtime or GPS accuracy improvement has been
physically measured by these automated checks.

## Matching rules

- Only completed, saved, socially eligible rides are indexed.
- Candidate selection uses indexed time overlap plus a roughly 25km latitude/
  longitude bounding box; exact distances use Haversine checks. Longitude
  handling accounts for latitude and the antimeridian.
- PostGIS was available but not installed in this database. The implementation
  deliberately uses portable indexed PostgreSQL queries and exact geometry;
  it does not replace the existing database.
- Matching interpolates at one-second timestamps only between adjacent, valid
  samples at most ten seconds apart. Pauses, explicit breaks, unknown gaps and
  zone interiors are never interpolated across.
- Group suggestions require at least 600 seconds of overlap, at least 70% of
  overlapping seconds within 100m, movement and a bearing difference <=60°.
  Missing/gap seconds stay in the overlap denominator. Both ride audiences must
  allow the other rider to see the ride. Confirmation revalidates the match and
  current consent/age/zone/block/audience policy.
- Passed encounters require simultaneous positions within 50m, not sustained
  parallel travel; opposite-direction brief passes are allowed. A target must
  currently be an opted-in adult whose ride the viewer can see. History is
  owner-only, latest first and capped at 20 distinct riders; confirmed same-group
  encounters are suppressed. Passing itself sends **no notification**.
  Returned encounter times are rounded to 15-minute buckets on the server;
  exact pass times plus the owner's raw route must not reconstruct a target pin.
  Other riders do not receive exact GPS-derived ride start/end timestamps.
- Late upload matching is limited to rides ending within the previous 48 hours.
  Unconfirmed detected suggestions expire in seven days.
- A durable job generation prevents an older worker from deleting a newer
  privacy/edit-triggered re-index request. Leases and cursors bound each pass.

## Raw-data retention and deletion

Normalized raw samples expire after 90 days; owner detail also filters expiry
on reads, so delayed cleanup cannot expose expired samples. Legacy JSON copies
are backfilled into a timestamp-free simplified route and cleared in bounded,
resumable batches. Expired exact bounding coordinates are cleared too.
Expired/abandoned staged uploads are removed. The device queue expires old
unfinished uploads and retains a visible expiry state instead of uploading them.

Permanent account deletion requires the exact typed confirmation in Privacy.
It removes the account's routes, raw points, matches, queued work, social data,
photos and reminder installations while preserving other riders' own rides.
A hashed tombstone immediately rejects old sessions and prevents identity
auto-provisioning from resurrecting the account. Authentication-provider
deletion is retried durably by the worker.

Devices register an opaque cleanup proof while authenticated. Its HMAC uses
the server's stable `SESSION_SECRET`; it can check **only a boolean deletion
status**, not sign in, fetch data, change an account or reveal profile fields.
This permits cleanup on a reconnected device even when Clerk has already
revoked its session. Proofs are sent in POST bodies, not URLs or logs. Normal
session expiration or a network error never authorizes erasing local rides.
Local cleanup is owner-scoped, retries on foreground/connect events and does
not stop another signed-in rider's recorder. Offline devices cannot be
remotely erased until they reconnect and run this version of the app.

Keep `SESSION_SECRET` strong and stable across server restarts. Rotating it
invalidates previously issued device cleanup proofs; plan device cleanup/key
rotation accordingly.

## Worker and database operation

The API starts a social worker on its existing service, waking about every
30 seconds. One cycle processes up to four jobs, twelve candidates per page.
Raw retention and expiry cleanup run hourly; a full legacy backfill batch
requests another bounded pass rather than waiting another hour.

The job tables survive API restarts. If the hosting service sleeps, there is
no guarantee a timer runs while asleep. An always-running service or an
external scheduled request is needed for predictable maintenance/push timing.
The protected maintenance endpoint is:

```
POST /api/redline/social/maintenance
x-mototrack-job-secret: <SOCIAL_JOB_SECRET from the secret store>
```

It is disabled without the secret. Never paste the real value into docs,
commands, chat or source control. Configure a scheduler through the hosting
platform's approved secret flow. This work does **not** publish the app or
configure an external production schedule.

Group/follow messages also have a durable in-app inbox. Push submission
rechecks consent, blocks and current group visibility under account locks.
Provider acceptance is claimed before submission: uncertain delivery is not
blindly retried. An already submitted OS notification cannot be recalled.
No GPS is included in a push. Native delivery still requires working
APNs/FCM/Expo credentials and device permission; registration in a web preview
does not prove native push delivery.

Schema additions live in the existing shared Drizzle schema. Development was
updated additively with the existing database push command, without replacing
the database, wiping rows, startup DDL or production SQL scripts. Use the
project's managed schema-diff/publish process for production and review the
additions before publishing.

## Map provider configuration

- The connected Replit Google Maps integration provides proxied server API
  access. Its credentials stay behind that proxy; it does **not** supply the
  native Android SDK's manifest key. Do not extract or embed the connector's
  server credential, or replace native map rendering with proxied tile scraping.
  Connecting it alone does not configure the Android map.
- Apple/default maps need no Google key on iOS.
- An installed Android build needs `GOOGLE_MAPS_ANDROID_API_KEY` in the native
  build environment. The config plugin places it in Android manifest metadata,
  not the JavaScript bundle. It intentionally fails Android prebuild when
  missing instead of shipping a silently blank map.
- Enable Maps SDK for Android and restrict the key to the final Android
  application ID and its signing certificate SHA-1. Restrict its API scope.
  Do not reuse a server Geocoding/Directions key or put a server credential
  behind an `EXPO_PUBLIC_` variable.
- Provide the separate Android SDK key through the workspace's secure Secrets
  form, never chat or source. Keep it available in the native build environment;
  a server connection is not a replacement for this build-time configuration.
  Google's setup and restriction instructions:
  https://developers.google.com/maps/documentation/android-sdk/get-api-key
- The Android key's presence in workspace Secrets was confirmed without
  reading its value. Three isolated native-plugin checks passed using a fake
  fixture key: manifest-only insertion, replacement without duplicate metadata,
  and an explicit error when missing. These do **not** validate the real key's
  enabled APIs, package/SHA-1 restrictions or authorization on a phone.
- Final Android package and iOS bundle identifiers, signing and store
  provisioning still need to be chosen/configured before release. The existing
  `redline` deep-link scheme is preserved; it was not silently renamed.
- Native map configuration and background-location capabilities require a new
  installed native build. JavaScript bundling/Expo Go do not validate manifest
  keys, signing, native permissions or locked-screen recording.
- The app adds no tile scraping, bulk downloads, persistent map snapshots or
  custom cache of Apple/Google map data. Normal provider SDK behavior and
  attribution remain intact.

Encounter locality labels use a small local Natural Earth **1:50m populated
places** dataset, rounded before nearest-city calculation. They are explicitly
approximate, never encounter pins or house/road addresses. No recorded GPS is
sent to an external geocoder for this feature.

Source: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_populated_places.geojson

License: Natural Earth public domain, https://www.naturalearthdata.com/about/terms-of-use/

## Verification and release checklist

Run deterministic geometry, access, upload, retention, account-deletion,
allowance, recording and battery regressions:

```
node scripts/test-ride-social.mjs
pnpm --filter @workspace/redline run typecheck
pnpm --filter @workspace/api-server run typecheck
```

The database suites use unique fixtures and run serially because they assert
preservation of pre-existing rows. Do not run those preservation snapshots
against each other's in-flight fixtures.

At implementation checkpoint, all 110 checks passed, including three
native-map configuration checks and five client invite/timezone regressions.
Both typechecks passed. Run them with `node scripts/test-ride-social.mjs`.
The invite API check sends an actual generated mixed-case code through the
same client command adapter used by manual entry and deep-link joining.
Event wall-clock input and display use the selected IANA zone, not the device
or viewer zone. The form rejects nonexistent/repeated daylight-saving times
with an explanation rather than guessing an offset; it has no offset selector.
The signed-in browser recovery journey verified local persistence across reload,
resume after a failed second chunk, replay after a lost finalize response, one
saved ride/one credit, and raw local-payload removal only after acknowledgment.
Both iOS and Android JavaScript bundles compiled and passed syntax checking.
These checks do not claim a native device test.

Before a public/native release:

- Configure and restrict the Android key, app identifiers and signing.
- Build/install on iOS and Android; exercise permission denial, retry, Settings,
  first When In Use/Always request, Android foreground-service notice and
  pocket/locked-screen recording, pause/resume and poor signal.
- Compare a real ride's route, timestamps, motion gaps, accuracy and battery
  usage to the existing recorder. Check maps, attribution and reduced motion.
- Exercise actual airplane-mode/force-stop/relaunch recovery on device. OS
  force-quit is a recovery limitation, not promised continuous capture.
- Configure/test push credentials, signed-out notification taps, all-device
  reminders and revoked-account cleanup on a second device.
- Configure production maintenance scheduling; monitor job backlog, failed
  syncs and uncertain pushes. Add a human moderation workflow for reports.
- Review production schema changes and raw-data retention operation; do not
  infer that development schema updates already changed production.
