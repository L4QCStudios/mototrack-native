# Battery-conscious ride recording

## Changes

| Work | Before | Now |
| --- | --- | --- |
| GPS accuracy request | BestForNavigation, including extra navigation sensors | Highest: best available positioning without requesting navigation extras |
| Android minimum update interval | 1 second | 2 seconds |
| Movement filter | 3 metres | 5 metres |
| Display clock | Every second, even idle/backgrounded | Only during a live ride with the app active |
| Route snapshot refresh | Database read and growing-array copy on every engine update | Only with an active foreground UI; reload on return |
| Allowance polling | Every 15 seconds during a ride | No periodic polling during recording |
| Native query visibility | Per-screen resume listeners, no global focus bridge | One global bridge; no background interval network requests; stale queries refresh on return |

No new battery/location package, permission, appearance control, backend endpoint
or native identifier was introduced. There is no need to enable an optional
mode: the policy is the default.

## Accuracy and recovery boundaries

- This is still high-accuracy GPS, not coarse cell/Wi-Fi positioning.
- Android's 2-second interval and the 5-metre distance filter are requests to the
  OS, not timing guarantees. Like any sampling change, they can affect very
  short/tight turns; validate on real riding routes before making accuracy claims.
- Locked-screen capture stays enabled in an installed native app. Automatic
  location pauses remain disabled so traffic lights do not silently end a ride.
- GPS tasks still commit accepted fixes to the same transactional SQLite
  journal. WAL, FULL synchronous durability, timestamps, gap detection, account
  isolation and save idempotency are unchanged.
- The existing 1-second native delivery setting is retained rather than adding
  a long in-memory batch window that could lose more of a ride on interruption.
- Foreground UI work stops when hidden; GPS capture does not. Returning to the
  app loads the persisted points and recomputes elapsed time from timestamps.
- Start-ride eligibility, explicit refreshes, save invalidation, month resets
  and Pro-expiry checks remain in place.
- Expo Go/browser preview still cannot prove locked-screen/background capture.
  Force-quitting or OS battery restrictions can stop native recording.

## Verification and measurement

Automated checks cover idle/background clock suppression, listener cleanup,
resume behavior, query-focus gating, allowance polling and timestamped samples.
The existing recording-engine suite covers pauses, interruption recovery,
durability failures, account changes and save retries.

Run both suites using the already-installed build tool and Node test runner:

```sh
pnpm --filter @workspace/api-server exec esbuild ../redline/lib/power-policy.test.ts ../redline/lib/recording/engine.test.ts --bundle --platform=node --format=cjs --out-extension:.js=.cjs --outdir=../../generated-artifacts/battery-tests
node --test generated-artifacts/battery-tests/power-policy.test.cjs generated-artifacts/battery-tests/recording/engine.test.cjs
pnpm --filter @workspace/redline run typecheck
```

These checks do **not** measure battery draw. Do not promise a percentage saving
or zero battery use. GNSS tracking still consumes power.

For device measurement, compare the same route and duration on the same phone,
with the same screen brightness, network conditions, initial battery level and
OS battery settings. Use installed native release builds, not Metro/Expo Go.
Include a 30–60-minute locked-screen ride, traffic stops, a resume/finish/save,
and verify route continuity, distance, elapsed time and the final route segment.
Record battery percentage/hour (or platform energy measurements) and compare
to the pre-optimization version. Test iOS and Android independently.
