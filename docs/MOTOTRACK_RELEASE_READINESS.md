# MotoTrack release-readiness audit

> Historical audit. Current App Store preparation and unresolved gates are in
> [`release/README.md`](release/README.md). Test Store purchasing has since been
> disabled at the owner's request. The old results below are not current store,
> provider or physical-device signoff.

Audit date: November 29, 2026 UTC (November 28 in Mountain time).

## What this report means

This is a development-environment audit, not a promise that every possible device,
network or operating-system condition is flawless. Automated simulations, browser
journeys, source review and native JavaScript compilation provide different kinds
of evidence. None substitutes for locked-screen tests on physical phones.

The automated and browser audit is complete. This is **not production signoff**:
live-service activation, physical-phone testing and the known gaps below remain.

## Changes made during the audit

- Replaced the authenticator setup's external QR image service with the existing
  on-device SVG QR renderer. Setup keys and `otpauth` URIs no longer go to a QR
  website. Manual entry/copy remains available. Encoding errors show a generic
  message without logging the key or taking down the page.
- Hardened the production static server: literal platform manifest allowlist,
  decoded-path and real-file containment, symlink-escape rejection, exact
  mount-prefix boundaries, and resilience to malformed request URLs/Host headers.
- Removed an unused Zod 3 dependency from the design-system package. Application
  APIs already used patched Zod 4; no breaking schema-library migration was made.
- Updated the transitive CSS selector parser to the compatible patched 6.1.5
  release. Its current direct parent pins the older version, so a narrowly
  scoped dependency override is retained.
- Added regression coverage for local authenticator QR generation, QR failure
  fallback, file-path containment and production HTTP request handling.
- Fixed adding crew by code and opening shared rider-code links. The client now
  uses the existing exact-code server query instead of searching bootstrap data
  from which other riders' codes are deliberately removed.
- Separated feed-card navigation from cheering so interactive buttons no longer
  sit inside the card's navigation control.
- Labeled other riders' rounded time summaries as approximate. Owner recordings
  retain exact seconds; intentional server privacy rounding was not removed.
- Prevented a saved-ride detail screen from falling back to cached data after
  an explicit 401/403/404 denial. Those terminal reads no longer retry repeatedly.
- Preserved tenths of a mile in detailed monthly/seasonal totals and history-chart
  labels. A short ride no longer appears as zero total miles on that page, and
  chart values are not rounded before calculating bar proportions.

No real purchases, ads, push messages, SDK upgrades or destructive real-account
tests were performed. The existing account's complimentary Pro entitlement was
preserved. All write-heavy browser tests used synthetic accounts.

### Previously configured authenticators

If someone used authenticator setup before this fix, the previous QR request may
have disclosed their setup key to the QR service. This does not prove misuse.
Re-enrolling that authenticator replaces the old key. This audit deliberately did
not rotate anyone's key or disable their sign-in method.

## Verification matrix

| Area | Evidence and result | Remaining limit |
| --- | --- | --- |
| Type safety | Full workspace type checks passed after the fixes. | Not a native runtime test. |
| Regression suite | Final combined suite: **419/419 passed**, including 11 added audit cases. | Simulations cannot cover every device/OS/network condition. |
| Authentication | Guest Home, sign-in, registration and reset forms mounted; helper-authenticated browser session worked. | Real email delivery, password reset delivery and Google callbacks were not exercised. |
| New-account tour | Offered to a new synthetic account; Next, Skip and replay worked. | Physical-device presentation remains unverified. |
| Garage and Pro | First bike usable on Free; extra bike visible but locked; locked reads/edits/service writes rejected; Pro unlocked all bikes; expiry relocked only extras; locked-bike deletion preserved the primary. | No live billing provider. |
| Recording | Simulated moving browser GPS, pause/resume, finish and persisted samples passed. Pause stopped timer/sample progression. | Browser GPS simulation is not real GPS or background tracking. |
| Offline recovery | Offline Save kept a local backup; server count stayed zero until reconnect; automatic sync committed exactly one ride and showed “Saved to your account.” | The browser run did not click manual Retry; retry/finalize/idempotency paths are covered by regression simulations. |
| Ride statistics | The simulated ride saved 0.3265 miles over 1.45 minutes, displaying 13.5 mph average. Month/season switching passed in the browser. Missing GPS speed correctly displayed N/A. Final display regression verifies 0.3 miles, 1:27 and 13.5 mph rather than a zero-mile total. Formula/unit/pause/quality tests passed. | Stats currently request at most 1,000 rides; see known gap below. |
| PNG sharing | Acknowledgement gated export; browser preview and download produced a valid 1600×400 PNG. Ownership/privacy and native delivery adapters passed simulations. | Physical Apple Photos/Android gallery save and native sharing are not proven. |
| Crew, feed and event journey | Two synthetic riders sent and accepted a request by code after the fix; rider-code links resolved. Private/Crew/Public access and non-owner write denial passed. Event creation saved the supplied title/date/timezone; RSVP and withdrawal persisted. Card DOM had no nested interactive controls; cheering did not navigate and the body opened the ride. | Cross-device updates use refresh/polling rather than a realtime stream. |
| Seasonal encouragement | Simulations cover 420-hour cadence, UTC winter exclusions, June 1 kickoff, consent and deduplication. | No live push was sent or scheduler activated. |
| Garage service reminders | Simulations cover oil/tire mileage, service-cycle deduplication and independent consent. Source/component checks confirm the separate opt-in is on Garage, not Profile. | The browser journey did not click this toggle; real delivery requires native configuration and a scheduled worker. |
| Event reminders and travel | Simulations cover separate opt-in, Going RSVP, 7 PM recipient timezone, DST, travel check-in, cancellation and deduplication. | A phone must check in to report its current timezone; travel cannot be inferred while it never reconnects. |
| Nearby discovery | A Denver event appeared nearby in Denver and was excluded in Rome. 160 km regional filtering and missing-location/privacy regressions passed. | Real device location/map-key behaviour is not proven. |
| Leaderboard | Existing ride qualification and corroborated hosted-event rules passed simulations; creation alone does not earn led-event credit. The compact rankings entry mounted in Profile. | Browser qualification evidence was not collected; policy evidence comes from regressions. Not a production load or fraud-resistance guarantee. |
| Music and battery | Source policies and tests preserve background-aware polling/ticking and silent notification settings; no app audio-session/playback API was found. | Actual battery drain and Spotify/Apple Music coexistence require physical-device observation. OS/channel settings still apply. |
| Account settings/deletion | A profile edit survived reload. Ride/event opt-ins persisted independently, explained unsupported browser push, and were restored. Empty/incorrect deletion confirmation stayed disabled; exact confirmation deleted both disposable accounts, cleared their app data and signed them out. The real account's Pro entitlement was unchanged. | Deletion tombstones remain intentionally; provider-side authentication cleanup completion was not independently verified. |
| iOS and Android | Both complete, non-lazy native JavaScript bundles compiled and parsed successfully, requested sequentially from managed Metro. | No binary build, signing, installation, native preparation or physical-device signoff claimed. |

## Security results

- Dependency rescan: **0 critical, 0 high, 1 moderate**.
- Source-code scan after the fixes: **no findings**, scan complete.
- Final privacy/data-flow scan after the application fixes: **no findings**.
- The authenticator issue was found manually; clean automated scans alone were
  not treated as proof of safety.
- Remaining moderate advisory: `minimatch 10.2.6`,
  `GHSA-g3hv-75wg-m249` / `CVE-2026-118764`, through Expo fingerprint tooling.
  The advisory requires `optimizationLevel >= 2`. The installed fingerprint
  caller creates matchers with `{ dot: true }` and the default optimization
  level of 1. No app API accepting attacker-controlled globs was found.
  The available patched package is a breaking major release; even the current
  latest parent still depends on minimatch 10. An unverified global major
  override was not forced into the native toolchain.

## Release blockers and known gaps

1. **Purchases and rewarded ads are still simulations/placeholders.** The app's
   real purchase provider, store entitlement lifecycle and ad-network verification
   are not connected. The manual test Pro grant is not a purchase integration.
2. **Push delivery is not activated/proven.** The separate reminder worker,
   scheduler, native provider credentials and physical lock-screen arrival require
   controlled activation and testing. The HTTP server does not run the reminder
   dispatcher as an implicit timer. Do not promise that enabling a preference in
   web preview means a push will arrive.
3. **Lifetime statistics over 1,000 rides are incomplete.** The Stats screen
   currently requests a capped ride list. This matches the existing queued
   lifetime-statistics fix; it was not silently marked complete by this audit.
4. **Native verification remains essential.** Expo Go/browser foreground behaviour
   does not prove pocket/locked-screen GPS, background permissions, force-quit
   recovery, OS battery restrictions, native Maps credentials, real push or Photos.
5. **Real authentication delivery and callback paths remain unverified.** Test
   helper sign-in does not prove email inbox delivery, Google callback behaviour
   or authenticator scanning/verification on a real phone.
6. **Cross-device privacy refresh is not instantaneous.** APIs enforce the
   current audience at read time, and the detail page now rejects cached fallback
   after an explicit access denial. Already displayed data on another device may
   remain until refresh/polling. The queued immediate-privacy-refresh work is not
   fully implemented by this narrow detail-page fix; previously downloaded copies
   can never be revoked.

Road discovery remains intentionally deferred. This audit did not restore Roads,
add a photo editor, or implement other queued enhancements.

## Required physical-phone checks before release

Run on a physical iPhone and Android phone with an installed native build:

- Record a known route with the screen locked and music already playing. Include
  stops, pause/resume, poor signal and a network outage; compare distance and
  elapsed active time to independent reference data.
- Observe music volume/playback at start, pause, finish and notification arrival.
  Measure battery use over a representative ride, not a few simulator minutes.
- Reopen after OS eviction and after deliberate force-quit; confirm the app's
  limitations and recovery messages remain accurate, without claiming uninterrupted
  tracking when the OS stopped it.
- Deny/regrant location, background location, notification and Photos permissions;
  confirm clear recovery instructions and no render error.
- Sign the same test account into both phones; verify saved bikes, rides, Pro and
  settings follow the account. Unsynced local recordings cannot appear remotely
  until uploaded.
- Exercise a controlled real reminder campaign and inspect delivery/receipts,
  timezone changes after check-in, RSVP withdrawal, sign-out and opt-out.
- Save a PNG into Apple Photos and Android gallery, open it there, then share it
  into another app. Verify the original PNG and transparency survive.
- Use two separate test accounts for crew invitations, privacy and event RSVPs.
- Run the actual store purchase/restore/cancellation and real rewarded-ad flows
  only after those providers are connected.

## Reproducible checks

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
node scripts/test-ride-social.mjs
node --test artifacts/redline/server/static-path.test.cjs
node --test artifacts/redline/components/authenticator-qr.test.cjs
node scripts/check-native-js.mjs ios
node scripts/check-native-js.mjs android
```

The regression database fixtures are isolated and cleaned up. Do not run those
database suites concurrently with other write-heavy audit fixture jobs: they
assert preservation of pre-existing rows.

Native bundle checks use the running managed Metro server, not a second server.
Run browser checks before native compilation. If returning to web testing after
compiling both native graphs, restart the managed Expo workflow first. During
this audit a development-server SIGKILL/502 interrupted browser checks after
native/scanning workloads; successful JavaScript compilation is not a physical
phone performance or battery measurement.
