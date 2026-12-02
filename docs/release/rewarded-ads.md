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
- Wire the prepared durable intake and run its recovery/health commands on a
  monitored production schedule **before enabling ads** (details below).
  Public callbacks remain disabled. No production scheduler, live alert destination
  or provider configuration was activated by this preparation.
- Physically test iOS/Android completion, cancellation, duplicates, sign-out,
  recording/background behavior, consent and Spotify/Apple Music coexistence.

Sources:
- https://docs.page/invertase/react-native-google-mobile-ads/installation/expo
- https://developers.google.com/admob/android/ssv
- https://docs.replit.com/features/artifact-types/building-mobile-apps

## Durable verification-outage recovery (prepared, public ingress still off)

Google only retries callbacks briefly. `intakeRewardCallback` now commits the
**original ASCII query bytes** in PostgreSQL before a future adapter could
acknowledge delivery. Inspection checks bounded syntax and a matching existing
server intent, subject, unit and earned-time window; **none of that is signature
verification or permission to grant a ride**. Recovery always verifies Google's
ECDSA signature over the original bytes, then invokes the existing transactional
receipt/account/intent boundary. Never decode/reorder a query before intake.

Limits:

- 8 KiB per callback; 2,000 rows globally (under 16 MiB of raw query payload,
  excluding PostgreSQL/index overhead); three distinct queries per intent.
- Six intake attempts per intent per minute, 120 per minute globally, and eight
  concurrent intake calls per API process. Durable counters/capacity locking work
  across processes. Malformed/unknown-intent input creates no inbox namespace.
- Exact-query duplicates do not extend retention, retry timing or the lease.
  Busy/rate/capacity rejections are explicit backpressure, not successful intake.
- Recovery eligibility lasts at most 48 hours, bounded by the signed timestamp
  and first intake. Cleanup removes expired raw queries; active leases can delay
  cleanup by up to two minutes. If all cleanup workers are stopped, expired bytes
  remain until the next run, but cannot earn a credit. Do not promise deletion
  while every worker/database is unavailable.
- At most 128 claims, including abandoned claims. Exponential retry delay starts
  at 30 seconds and caps at 30 minutes. Each finite run processes at most 20 rows.
  Key-service/database failures and unknown signing keys retry within these bounds.
  Forged signatures and other definitive invalid proofs are deleted, not retried.
- The account lock samples the current UTC month at grant time: no old-month
  credits, cancelled-intent bonuses, Pro bonuses or duplicate grants.

Workers use short, expiring, fenced leases and `SKIP LOCKED`. Provider calls hold
no database transaction. A crash after the credit commits but before queue
acknowledgment replays the same receipt safely. Account deletion cascades through
pending raw callbacks, including ones being verified; a late worker cannot
recreate the account. Completed/rejected/expired raw callbacks are removed rather
than copied to a permanent dead-letter log.

### Operations

Build the API normally, then use its **server-only**, finite commands:

```sh
pnpm --filter @workspace/api-server run rewards:recover
pnpm --filter @workspace/api-server run rewards:health
```

`rewards:health` is read-only. Both commands emit aggregate counts, bytes,
oldest age, last run/success/retry timestamps and alert booleans—not query strings,
signatures, subjects, account IDs or intent IDs. Exit 0 means no health alert,
1 means the command failed, and 2 means an alert requires attention. Recovery
errors are sanitized; never add raw exception/query logging. Existing HTTP request
logging strips the query portion of URLs.

Before activation, configure an independent scheduler to run recovery at least
every minute and a monitor to check health even when the worker is stopped.
Alert on nonzero command exits: pending work with no worker run for five minutes,
80% queue occupancy, verification delays of 15 minutes, recent retry/limit events,
or expired pending rows. Provision enough runs/replicas for expected throughput
(20 attempts per run is not a claim of 120 successful recoveries/minute).
Connect the selected alert destination and exercise it before relying on ads.
Nothing automatically starts this worker from HTTP requests or app startup.

The future public adapter must return success only after committed intake (not
after merely receiving a request), and return retryable failure on database,
capacity or rate failures. No queue can recover a callback it never received or
could not persist; indefinite outages, lost signing keys and monthly expiry are
not promised recovery. The current `/admob/ssv` route still returns 503 without
writing anything, and simulated rewards still return 410.

### Verification

`pnpm --filter @workspace/scripts run test:reward-recovery` uses local EC fixtures,
real isolated development database rows and separate short-lived processes.
Coverage includes original percent-encoded signed bytes, restart/post-grant crash,
six-hour key-provider outage, unknown-key rotation, invalid signatures,
concurrent/abandoned/fenced leases, retention/attempt ceilings, inbox flooding,
old-month/cancelled/Pro eligibility, aggregate monitoring and account deletion
during verification. Tests never call Google, activate ads or use real accounts.

Current verification passed 44 recovery/reward/allowance checks, three disabled-ad
UI-control checks, 20 language/compiled-render checks, and API/database type checks.
These are fixture and development results, not live AdMob delivery or production
scheduler/alert evidence.
