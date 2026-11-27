# MotoTrack startup sequence

- The existing native splash and shared font gate remain intact, including
  fall-through when fonts fail.
- Browser HTML displays the exact design-system logo while JavaScript/fonts
  load. Its placeholder lives outside the app root and fades away only after
  a branded React view lays out. Expo's injected attributes and bootstrap
  nodes remain intact.
- The one-time logo transition takes 740ms. Providers and navigation mount
  underneath, preserving initial deep links and recording recovery. It does
  not wait on API calls or claim that data loaded successfully.
- Reduced motion skips the transition. Backgrounding stops it; the loading
  spinner is also unmounted while backgrounded. No startup sound, haptics,
  network request or permission prompt was added.
- A consistent branded surface replaces the auth-bridge spinner without
  changing token setup or readiness checks. The root also exports Expo Router's
  inherited route-loading fallback. Development lazy-route mode can still show
  Expo's own bundling UI while it compiles individual screens.
- The overlay does not replay on navigation, resume or account changes within
  the same JavaScript launch. Obscured controls cannot receive taps during it.

## Verification

`node --test artifacts/redline/components/startup.test.cjs` runs eight isolated
handoff/effect-lifecycle checks with mocked animation and app-state ports. These
are not physical-device rendering tests.

The app typecheck, live HTML branding/bootstrap assertions and iOS/Android
JavaScript bundle checks also passed. Native-device animation and cold-launch
timing have not been measured. Browser snapshots advanced past the overlay but
still showed the existing blank Home content above the tab bar; this change
does not claim to resolve that separate preview-rendering issue.
Authentication, recording, saved-ride privacy
and existing product screens were not changed by this startup-only update.
