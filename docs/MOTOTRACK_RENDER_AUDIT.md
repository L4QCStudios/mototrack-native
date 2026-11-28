# MotoTrack cross-platform rendering investigation

## Confirmed fixes

### Android Expo Go startup error

The native reminder provider subscribed to remote push-token changes even when
push delivery was unavailable. Expo SDK 58 throws synchronously for that
subscription in Android Expo Go. Guarding permission requests alone was not
enough.

Notification listeners and displayed-notification cleanup now respect the same
native capability check as registration. Unsupported Expo Go/simulator sessions
remain usable without pretending push delivery is configured. Supported installed
builds retain their existing listeners, account consent, routing and silent
presentation policy.

Regression tests make unsupported SDK calls throw, including Android Expo Go
and both iOS/Android simulator capability cases.

### Inactive web tabs exposed hidden controls

Covered inactive tabs stayed mounted, but the router's HTML `inert` prop was
filtered by the installed React Native Web version. Their headings and controls
were still accessible underneath the visible tab.

A web-only, focus-aware scene wrapper now hides inactive scenes without
unmounting their state. Native tab behavior and existing branding are unchanged.

Browser verification covered Home → Feed → Garage → Home, opening Sign In and
returning with Back. Only the active scene's controls remained visible and in
the accessibility tree. No focus-context exceptions or restoration failures
were observed.

## Investigation results

- Fresh guest browser visits rendered Home, Feed, Record, Events, Garage,
  Sign In and Groups without uncaught exceptions.
- Plan a ride correctly sent a signed-out visitor to Sign In.
- The apparent web blank page occurred while Metro bundled a lazy screen on
  cold development loads. Full content appeared after bundling. The automated
  snapshot's short initial capture window can still show that development
  loading state; it is not evidence of successful native rendering.
- Weather requests initially timed out with HTTP 503 and the UI showed
  “Weather unavailable.” Direct upstream, API and subsequent browser requests
  recovered. No alternative provider or fake weather data was introduced.
- Earlier navigator reconciliation warnings were not reproduced in the fresh
  browser journey. Native runtime reproduction remains unverified.

## Checks completed

- `node scripts/test-ride-social.mjs`: **296 passed**, zero failed.
  Includes account isolation, auth navigation, event forms, recording,
  save/upload recovery, reminder consent and Garage alert logic.
- App and API TypeScript checks passed.
- Full non-lazy iOS JavaScript bundle: **16,586,465 bytes**, successful.
- Full non-lazy Android JavaScript bundle: **16,688,676 bytes**, successful.
- Managed Expo workflow restarted once and served web and native bundles.

## Evidence limits

Native bundling and mocked SDK tests do **not** prove UIKit/Fabric rendering,
real push delivery, GPS capture with the screen locked, or audio coexistence on
a phone. No native simulator/device UI was driven during this investigation.
Browser checks used guest flows, not authenticated account journeys; account
behavior was covered by regression harnesses rather than browser sign-in.

Installed development builds and physical iOS/Android testing remain necessary
for real push and background-location verification. Expo Go's missing native
push capability is not repaired by changing account preferences.

No real ride recording, rider-data mutation, real notification dispatch,
dependency upgrade, production migration or publishing was performed.
