# Account-wide ride reminders

## What is implemented

- **Off by default.** Profile → Ride reminders changes an authenticated account preference. Native permission is requested only by an explicit Enable/Connect action. Each phone must connect for that signed-in account; an OS permission inherited from another account is not itself a new account's device opt-in.
- Successful **new ride insertion** updates shared server activity in the same transaction. The editable ride date, quota eligibility, edits, soft deletion, discarded recordings, failed saves and idempotent replays do not reset it. Existing accounts bootstrap once from historical save instants, including soft-deleted rides. A rider with no saved rides uses their first opt-in instant.
- Inactivity reminders start after **420 elapsed hours (2.5 weeks / 17.5 days)** and recur no sooner than that interval while the account remains inactive. Each campaign targets all currently connected, permitted devices with persisted wording. A new ride on any device resets the shared inactivity clock. Missed intervals never generate a catch-up burst.
- Calendar rules use **UTC for everyone**, not phone timezone or hemisphere. **December, January and February** are silent. The next active-month run evaluates current inactivity once; it does not create winter backlog campaigns.
- **June 1 UTC** has one annual summer campaign, including recently active riders. It takes precedence over inactivity and starts a fresh 17.5-day encouragement cooldown, avoiding another nudge the next day. A missed kickoff is never sent June 2 or later.
- Separate banks have eight supportive messages each. Random selection excludes the account's last selection from that bank. Devices and retries use the stored message, not a new random prompt.
- A connected installation reports recording/paused/idle without sending coordinates. Either recording **or paused** suppresses the whole account. This conservative presence does not automatically expire: reopening and finishing/discarding a stale draft, or signing out, clears it.
- Taps go to Record, through normal authentication if signed out; they never start GPS. A different signed-in account does not open the old account's notification. Sign-out revokes the installation and dismisses its displayed reminder notifications.
- Browsers can change the account setting and report recording status, **but cannot receive native pushes**. Expo Go/simulators are not presented as native push verification.

## Scheduler: required before live delivery

The dispatcher is a **finite, separate process**, not an API interval, mobile timer, app-open check, or HTTP-triggered scheduler.

Build (workspace root):

```sh
pnpm install --frozen-lockfile
pnpm --filter @workspace/api-server run build
```

Dedicated scheduled run command (workspace root):

```sh
node artifacts/api-server/dist/reminders-worker.mjs
```

Configure an independent **Scheduled deployment/job** in Publishing for **`*/15 * * * *`**, timezone **UTC**, with the same production database binding as the API. Do **not** replace the API's web deployment with a scheduled-only process. If configuring the scheduled publisher requires a separate service/artifact, keep it a dedicated worker rather than altering the mobile or API web service. Follow [Replit's deployment guidance](https://docs.replit.com/features/publishing/deployment-types).

Review the managed database publishing/schema changes so the four additive reminder tables exist in the target environment before enabling dispatch. Do not point development fixtures at production or manually copy rider data.

Set the worker's non-secret **`RIDE_REMINDERS_DISPATCH_ENABLED=true`** only after native credentials and a real-device smoke check are ready. Without this explicit flag, the worker exits without sending. Its output contains aggregate counts only; exceptions, payloads and tokens are not logged. Use a scheduler failure alert for nonzero exits and check job run history. The run processes at most 500 due deliveries by default; later scheduled runs continue the remainder.

**This change does not publish or activate a production schedule.** A running development API or Metro server is not a substitute.

## Native setup: required before real pushes

1. Use an installed native build on a physical phone. The static Expo configuration includes the notifications plugin, but the existing app has **no configured Expo project ID**.
2. Configure the real Expo project ID through the native publishing configuration (available at `Constants.easConfig.projectId` or `extra.eas.projectId`). Do not invent an ID or substitute a Replit project ID.
3. Configure the app's APNs/iOS and FCM/Android push credentials through the supported native publishing flow. For Replit iOS, use its Launch/TestFlight flow; no EAS CLI, prebuild, or local native binary build is needed here. A changed native plugin requires a new installed build.
4. If Expo's optional enhanced push security is enabled for that project, supply `EXPO_ACCESS_TOKEN` to the worker through Secrets. Do not put it in the app bundle or source. Otherwise Expo's normal token-based push endpoint needs no additional server credential.
5. Open Profile in the native app and opt in. Permission denial, unsupported builds, and missing project ID display an explanation rather than a fake success. Connect each additional phone explicitly. Turning the account setting off stops future dispatches across devices.

Reference: [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/) and [delivery/receipts](https://docs.expo.dev/push-notifications/sending-notifications/).

## Delivery safety and honest limits

- User-row locks serialize ride saves, opt-out, presence, device changes and the bounded provider request. Each delivery is durably claimed **before** that network side effect; competing workers cannot send it twice.
- At most **three** attempts for explicit rejections (`MessageRateExceeded` or HTTP 429), with backoff. Current consent, current activity, presence, token ownership, campaign expiry and season are checked again before every attempt.
- A timeout, uncertain HTTP/provider response, crash after the claim, or lost response is **not blindly retried**. It can represent a push already accepted. This deliberately favors avoiding duplicate encouragement over guaranteed delivery. A crash can leave a `dispatching` row as an uncertain terminal claim; `unknown` records also are not resent.
- Expo does not offer a transactional exactly-once guarantee across our database and its network endpoint. Expo/APNs/FCM and devices can themselves delay, drop or duplicate pushes. We guarantee durable application-side campaign/device deduplication, not exactly-once physical delivery.
- Accepted tickets are checked after 15 minutes. Receipt checks are bounded at ten (and stop before Expo's 24-hour receipt retention); missing receipts become `receipt_unknown`. Receipt success means acceptance by APNs/FCM, **not proof of lock-screen arrival**. Accepted sends are never resent based on receipt failures.
- `DeviceNotRegistered` from tickets or receipts clears the matching device token, without clearing a newer rotated token or another account's registration.
- Campaigns expire at the end of their creation day. Provider messages expire no later than the end of that UTC day and at most one hour after dispatch. This prevents queued sends from becoming a winter or belated summer backlog.
- A phone recording offline is unknown until it reconnects. Offline sign-out from this app reports a failure instead of pretending the server detached it. Remote session revocation/account changes attempt proof-based cleanup on next contact, but a disconnected phone cannot revoke a server registration instantly.
- Already accepted/delivered OS notifications cannot reliably be recalled across devices on opt-out, a new ride, or account changes. Messages intentionally contain no rider name, ride history, location, or route coordinates; their internal routing payload contains only a campaign type, owner identifier and Record destination. Locally displayed reminders are dismissed on successful sign-out.
- Installation proofs are random, stored in native SecureStore (browser storage for preview), and only hashes are stored on the server. The unauthenticated detach endpoint is a narrowly scoped **revocation-only capability**: it cannot read or register anything and returns the same result for unknown proofs.
- The revocation client explicitly bypasses the session-token getter and omits cookies, retaining its ten-second timeout. An expired Clerk session cannot prevent this proof-only request from reaching the server; connectivity is still required. Client regression tests cover rejecting/missing token getters and successful continuation to sign-out.
- No email, SMS, advertising, location-based targeting, or road-discovery work was added.

## Verification

```sh
pnpm --filter @workspace/scripts run test:reminders
pnpm --filter @workspace/scripts run test:rides
pnpm --filter @workspace/scripts run test:recorder
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/redline run typecheck
```

Reminder fixtures use an injected clock and fake Expo transport, are restricted to freshly created owners, clean up afterward, and assert existing rides are untouched. They never send real notifications.

### Still requires a physical native build and production scheduling

Verify on each supported phone platform:

- Deny permission, revisit Settings, grant, connect; verify no repeated permission nag.
- Connect two phones; save on one and confirm the other's pending inactivity send is cancelled.
- In a controlled test account/environment, make the inactivity baseline eligible and let the actual scheduler/provider path run. Confirm lock-screen arrival while the app is backgrounded/closed, receipt status, and one delivery per device.
- Tap signed-in and signed-out notifications; confirm Record after normal auth and **no automatic GPS start**. Switch accounts and confirm no old-account screen or preferences appear.
- Pause/start a ride, opt out, and sign out while a send is pending. Confirm suppression/detachment and token rotation on reinstall.
- Use injected dates for June 1/winter checks rather than changing real riders' activity or waiting for calendar dates.

Native physical delivery and a live published scheduler have **not** been verified or activated in this development workspace.
