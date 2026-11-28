# Account-based Garage service alerts

## Behavior

- Garage has its own account opt-in, default **off**, independent of ride
  encouragement. OS authorization and a configured installed build are still
  required for mobile push; the account choice saves without them.
- Garage and dispatch use one server calculation across **all** saved,
  non-deleted account-owned rides attributed to an owned bike. Private,
  credit-free and older rides count. Other accounts, pending device uploads and
  deleted rides do not. There is no 300/1,000-ride feed cap in this calculation.
- Oil uses 3,000 tracked miles since its service mark; tires use 6,000. These
  are MotoTrack presets, not manufacturer guidance, an odometer or an assessment
  of tire condition. Unrecorded riding is absent.
- Existing baseline values retain their cumulative-tracked-mile interpretation;
  they were not rewritten. Removing the old feed cap can increase displayed
  totals. The app cannot reconstruct when historical service actually occurred.
- Marking service done reads the current authoritative mileage and changes only
  that service's baseline/cycle. An expected-cycle check prevents a retry of an
  old mark from resetting a later cycle. Unrelated edits retain delivery history.

## Dispatch and safety

The existing finite `reminders-worker.ts` path now plans Garage campaigns as
well as seasonal encouragement. Its existing activation guard is unchanged:
there is no startup migration, startup dispatch, HTTP-triggered send or new
scheduler. Service alerts do not use winter exclusions or summer/inactivity
timing; those encouragement rules remain unchanged.

Campaign identity is bike + service + cycle, not preference revision or phone.
Each installation has one durable delivery row per campaign. Later eligible
installations can join the same cycle, but previously accepted/uncertain
deliveries are never replayed. Preference re-enabling can revive known-unsent
cancellations only. Explicit provider rejection can retry within the existing
bounded policy; ambiguous acceptance/committed dispatch claims cannot.

Preflight checks current consent, bike ownership/existence, mileage/cycle,
installation/token and recording/paused suppression under the account lock.
Recording defers rather than expires a still-valid service alert. Service marks,
deletion and disabled consent cancel unsent work; reduced mileage is rechecked
before send. Already accepted notifications cannot reliably be recalled.

Authorized notification registration uses the account-first flow, including
Garage-only consent. Updated native clients present alerts silently, route taps
to Garage only for the matching account, defer signed-out taps through login,
and dismiss displayed service alerts on sign-out cleanup. Existing Android
per-installation channel acknowledgements remain intact: legacy installations
can retain their old channel's sound until the updated app reconnects.

## Verification and release limits

- Development schema was applied explicitly with Drizzle push. Production was
  not changed or published.
- The comprehensive regression run passed 290 checks initially. Four failures
  were incomplete test mocks; after fixing those mocks, the affected 41-check
  group passed. This covers all 294 unique checks, including the new Garage API,
  dispatcher, actual UI callback, native-handler, ownership and music-policy cases.
- Fixtures exercised more than 1,000 rides, threshold boundaries, already-due
  opt-in, concurrent workers, additional phones, token rotation, independent
  preferences, service resets/replay, deletion, reduced mileage, winter,
  paused recording, and ambiguous/crashed sends. Only fake push transport and
  fixture accounts were used; real riders received no test notifications.
- App/server TypeScript and sequential full iOS/Android **JavaScript compilation**
  passed; these are not installed native binary or physical-device tests.
- Installed-device push credentials, published scheduler activation and physical
  delivery were **not verified**. No dispatch activation was performed.
- The unauthenticated screenshot again showed the pre-existing tab-bar-only view
  on the separate Expo web origin, with no new runtime exception. Signed-in
  Garage was checked through isolated component/transport tests, not a browser
  or physical-device pass. The screenshot is not visual proof of that panel.

Run `node scripts/test-ride-social.mjs` for the comprehensive suite. Focused
checks can run the Garage dispatcher test through the scripts package's `tsx`,
and the native/component `.test.cjs` files through `node --test`.
