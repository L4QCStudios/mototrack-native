# Background ride recording

## Supported behavior

Redline registers its native location task before mounting Expo Router. Only an
explicit Start or Resume action starts location capture. In a native build with
foreground and background location permissions, the native location service can
record while the rider locks the screen or switches apps. Android shows an
ongoing recording notification; iOS shows its background location indicator.

Browser preview and Expo Go intentionally remain foreground-only. Switching
away pauses these recordings; returning does not silently resume GPS. The Record
screen explains which environment is in use. Ordinary navigation inside Redline
does not pause recording.

There is **no guarantee after force-quit**, Android force-stop, OS process
termination, battery restrictions, permission revocation, or disabled location
services. Do not describe the feature as unlimited tracking after the user closes
the process. This is active ride recording, not continuous passive tracking.

## Drafts and recovery

- Native drafts use an on-device SQLite journal. Each point is appended in a
  transaction together with its metadata, with a revision check; a growing GPS
  array is not rewritten every second.
- The browser uses owner-scoped AsyncStorage. Native and web stores are separate
  on-device stores, not cross-device draft synchronization.
- Capture uses native fix timestamps and accumulated active intervals, not JS
  timer counts. Pauses and long signal gaps break the trace instead of adding
  straight-line distance. Poor-accuracy fixes and impossible jumps are rejected.
- On return, Redline can attach to an already-running native service. A draft
  without a running service recovers paused, counting only through the last
  known fix, with explicit Resume and Finish controls. Hydration never starts GPS.
- Pause/Finish revoke incoming callbacks and stop location capture. Sign-out
  stops capture before ending the session, retaining the old rider's paused
  draft for that rider only. Other accounts cannot read or resume it.
- Ride details and audience are persisted. The first save payload and its
  owner-scoped recording key are retained unchanged for retries, including
  retries after reload or a lost server response. Editing becomes available
  again on the saved ride's page. Do not remove this freeze without designing a
  way to distinguish an uncommitted request from a response-loss retry.
- Successful save or explicit discard clears the local draft. The existing
  very-short-ride rule also clears a recording when the rider explicitly
  finishes it; all three original thresholds must be satisfied.
- Existing monthly allowance checks still run at Start and Save. Recovery and
  resume do not reserve or spend another credit. Ads remain suppressed while a
  draft is recording or paused, even on other tabs.
- Route arrays retain optional `breakBefore` markers through the API; the shared
  trace renderer does not join segments across these markers.

## Native setup and verification

Changes to native permissions/plugins require a newly built installed app;
refreshing browser preview or scanning an Expo Go QR does not apply them.
Keep static `app.json`, the existing app identity, native entry registration,
and the managed Expo workflow. Do not use a foreground JavaScript timer as a
background location substitute.

Source verification performed:

- Mobile and API TypeScript checks.
- Recorder state-machine regression tests via
  `pnpm --filter @workspace/scripts run test:recorder`.
- Existing privacy, quota, idempotency, and inactive-discovery regressions via
  `pnpm --filter @workspace/scripts run test:rides`.
- Expo configuration introspection confirmed iOS background `location` mode,
  the Always permission description, and Android background location and
  foreground-service permissions.
- An iOS JavaScript/Hermes export resolved the custom entry, headless task,
  SQLite, and the existing app modules. This is not a signed native binary or a
  real-device background test.
- A signed-in browser journey using browser-provided test geolocation verified
  pause/resume without a distance jump, paused reload recovery with retained
  title/audience/points and no automatic GPS request, failed-save retry to
  exactly one private ride, and local draft cleanup.
- A focused fresh-session check verified repeated Feed/Record and Garage/Record
  navigation kept recording and its timer running, then verified explicit
  discard. An earlier live-edited session had transient missing-context errors;
  these did not reproduce after restarting Metro and opening a fresh page.
  The underlying cause of that stale-session failure was not established.

Physical-device locked-screen/background behavior has **not** been verified in
this workspace. Before release on a supported native build:

1. Start with foreground and background permission, record outdoors, lock the
   phone for several minutes, then check route continuity and active duration.
2. Switch to another app and back. Confirm required platform recording
   indicators remain visible while recording.
3. Pause, travel, resume, and confirm no paused-distance jump or joined trace.
4. Finish/discard/sign out and confirm the OS location service stops.
5. Revoke permissions and interrupt the service; verify the route recovers
   paused without inventing elapsed time or restarting GPS.
6. Reload/relaunch, verify recovery and audience, retry a failed/lost-response
   save, and confirm only one ride is committed.
7. Switch accounts and confirm the previous draft is inaccessible, then sign
   back in as its owner and recover it.
8. Repeat the supported cases under relevant battery restrictions and denied
   permissions. Record OS/device and actual limitations; do not infer a pass
   from browser checks.
