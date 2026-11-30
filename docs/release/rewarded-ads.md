# Rewarded rides: secured preparation, not live advertising

## Current release behavior

- Real ads remain **off in every environment**. No ad SDK was installed.
- `POST /api/redline/rewards` permanently returns **410**, regardless of body,
  account, environment or client flags. Old app versions cannot use the former
  simulated completion to grant credits.
- `GET /api/redline/rewards/config` reports `available: false`.
- The reserved `GET /api/redline/rewards/admob/ssv` callback returns **503** and
  never invokes the prepared grant code. Do not configure it in AdMob yet.
- The app displays an unavailable-ad message, not a simulated video or
  completion button. Placeholder banners and post-save interstitials are off.
- Existing bonuses are retained. Five qualifying rides per UTC calendar month,
  short-ride treatment, deletion refunds and active Pro access are unchanged.
- RevenueCat remains separate; neither purchases nor test billing were enabled.

The owner explicitly approved securing the server while keeping ads disabled.
This is **not** a completed native ad integration or an App Store readiness claim.

## Prepared server boundary

`src/lib/rewarded-ads/` in the API artifact is not reachable as a live grant path.
It provides:

1. Server-issued, retry-safe intents bound to one account, a random provider
   subject, an opaque intent ID, an allowlisted SSV ad-unit identifier, one
   UTC month and a 30-minute presentation window. Intents cannot extend across
   the UTC monthly reset. Only one unexpired presentation may be pending, with
   ten new intents per account per hour. Requesting one requires explicit consent;
   this flag is **not** a substitute for Google's consent platform.
2. ECDSA SHA-256 verification of the **original query bytes**, before parsing
   trusted reward fields. Google keys use a fixed HTTPS endpoint, a five-second
   timeout, a 64 KB response limit, rotation refresh and a six-hour cache.
   No expired-key fallback is allowed. Duplicate parameters, missing signatures,
   changed rewards, wrong keys and stale/future timestamps fail closed.
3. An account-row transaction lock shared with ride saves and a durable provider
   transaction primary key. A transaction or intent can grant at most one ride.
   The owner and expected ad unit come from the server's intent, never from a
   client-reported completion. Account switching cannot transfer a reward.
4. Cancelled attempts and Pro accounts receive no bonus. A failed presentation
   without a signed completion receives nothing. A delayed callback can complete
   only an eligible original-month intent; it cannot fund a later month.
   A cancellation received after an already verified grant does not reverse it.
5. Account deletion cascades through intent data and removes the receipt's intent
   link. Minimal transaction ID, proof digest, month and outcome remain solely
   for deduplication; no account/profile identifier is sent to AdMob.

Tests inject local EC test keys into the prepared service. No HTTP endpoint
accepts a signing key, verification override, consent override or activation flag.

## Required before any real-ad activation

- Verify a **supported native publishing workflow**. AdMob's React Native SDK
  cannot run in stock Expo Go; installing a config plugin alone does not fix it.
  Do not introduce a custom development-build workflow as an unapproved workaround.
- Obtain the publisher-owned AdMob application and rewarded unit configuration
  for each supported platform. Map SDK unit IDs to their exact SSV callback IDs.
  Configure the reward as one `ride`; no arbitrary client unit is acceptable.
- Add authenticated intent/status/cancellation routes and a native adapter only
  after that workflow is supported. Serialize only the opaque presentation
  identifiers, never the internal account row. Check expiry and account identity
  again immediately before presentation; cancel on load failure, early close,
  account changes or a new recording. Never start ads during recording or pause.
- Obtain Google UMP/regional consent and any required platform permissions before
  SDK initialization. Provide approved publisher privacy disclosures. Explain
  that an optional video can affect music playback; do not promise music will
  continue during an ad. The current disabled implementation does not acquire
  an audio session or send ad-tracking requests.
- Connect the reserved callback to the prepared verifier only after an explicit
  activation review. A client SDK completion is a prompt to refresh/poll usage,
  **never** a credit grant. Recover after app restarts using server status.
- Check Google-signed dashboard test callbacks against the real published URL,
  with production-safe logging that excludes callback query strings.
- Add callback health monitoring and durable, bounded recovery for verification
  outages **before enabling ads**. Google retries only briefly; the prepared
  fail-closed verifier safely accepts a later retry but does not itself guarantee
  redelivery after a long outage. Do not claim provider-outage delivery is solved.
- Physically test iOS/Android completion, cancellation, duplicates, sign-out,
  recording/background behavior, consent and Spotify/Apple Music coexistence.

Sources:
- https://docs.page/invertase/react-native-google-mobile-ads/installation/expo
- https://developers.google.com/admob/android/ssv
- https://docs.replit.com/features/artifact-types/building-mobile-apps
