# Account-first rides and reminders

## Rider experience

Profile now says:

> Opt in to receive occasional ride reminders. You can turn them off at any time.

There are no reminder dates, intervals, countdowns, registered-phone counts or
Connect/Reconnect buttons. The setting is saved for the signed-in account even
in browser preview, Expo Go, a simulator, an unconfigured build or with denied
notification permission. Notification delivery is a separate status:

- Existing permission: register automatically; no permission prompt on login.
- Permission needed: offer **Allow notifications** explicitly.
- Permission blocked: offer **Open notification settings**.
- Unsupported/unconfigured build: explain that the account choice is saved,
  but mobile push is unavailable.
- Delivery error: offer retry without rolling back the account choice.

Account preference saves finish independently of slow push-token setup. A
duplicate pending preference press cannot reverse the choice. Settings load
independently of recording recovery; delivery waits for recording readiness so
presence is not advertised incorrectly.

The recording queue is now **Ride sync status**. Pending, uploading and
confirmed saved rides are distinct. Only a confirmed, non-discarded save says
**Saved to your account**. An offline route remains backed up locally until it
can upload with the app open and connected.

## Ownership and delivery

No ride-storage migration was necessary. Saved rides and usage already use the
authenticated account. The outbox selects the original owner, supplies that
owner's token without ambient cookies, and retains durable chunks/idempotency
keys for retry. Push registration is not part of recording eligibility or
account ride ownership.

Authorized delivery refreshes at login, foreground return, connectivity recovery
and native push-token rotation. There is no new periodic poll. Long-lived
notification listeners use the current refresh callback after recorder recovery.
An account opt-in plus an existing OS authorization permits fresh-phone setup;
the historical local `pushOwner` flag is not required for that setup.

Secure internal installation IDs/proofs remain necessary for revocation,
token rotation and safe account switching. Previously authorized social delivery
is preserved when ride encouragement is off. Stale account operations are
invalidated on sign-out/unmount, stale reads cannot replace a newer preference
save, and native token setup has a bounded wait so it cannot indefinitely hold
the installation cleanup queue.

There is no live-recording handoff between phones. Unfinished/offline routes
cannot be visible on another phone before upload.

## Unchanged behavior

- Existing account inactivity, seasonal exclusions, summer kickoff, message
  rotation and dispatcher duplicate-prevention rules.
- Recording permissions, GPS rules, ride allowances, privacy and offline data
  retention.
- Silent notification presentation and per-installation channel acknowledgements.
- Existing authentication configuration, API contracts and database schema.

Garage service-alert consent/dispatch was implemented separately; see
`MOTOTRACK_GARAGE_ALERTS.md` for behavior and release-verification limits.

## Verification

- `pnpm --filter @workspace/scripts run test:account-reminders`: 29 focused
  account/permission/component checks plus 9 music/notification compatibility
  checks.
- Existing outbox, proof-based revocation, reminder dispatcher and ride audience
  suites: 41 passing checks with isolated fixtures and fake push transport.
- App TypeScript and sequential full iOS/Android JavaScript compilation passed.
- No test push was sent to a real account. Existing saved rides were not
  transferred, deleted or rewritten.
- Signed-in Profile presentation was checked with isolated native component
  rendering, not a signed-in browser pass. The public screenshot on the separate
  Expo origin showed the previously observed tab-bar-only web view without a new
  runtime exception; it is not visual proof of the Profile panel.
- Physical-device push delivery, installed-build credentials and published
  scheduling were not verified. Browser preview/Expo Go cannot establish those
  results.
