---
name: Seasonal reminder delivery policy
description: Shared timezone and duplicate-avoidance tradeoffs for ride push reminders.
---
Use UTC for the shared seasonal calendar. Inactivity reminders repeat every **2.5 weeks (420 elapsed hours / 17.5 days)** while the account has not recorded a ride. A summer kickoff starts the same encouragement cooldown rather than prompting again the next day.

**Why:** The user chose identical seasons for every rider rather than device-specific calendars, and later increased recurring inactivity reminders to every 2.5 weeks. One consistent timezone prevents devices from disagreeing at month/day boundaries.

**How to apply:** Keep server scheduling, retry preflight, expiry and settings copy aligned. New rides reset the account-wide clock; delayed/winter runs must not generate a catch-up burst or closely spaced reminders. Do not infer a hemisphere or introduce per-rider seasons without a new request.

Prefer missing an uncertain push over sending duplicate encouragement. An external push provider cannot participate in a database transaction; a timeout or crash may happen after provider acceptance.

**Why:** The accepted requirements prioritize one campaign per due encouragement and at most one accepted dispatch per device for that campaign. Retrying an ambiguous network outcome can violate that promise.

**How to apply:** Retry explicit non-acceptance only; never casually recycle uncertain claims or resend already accepted tickets. Native delivery, credentials and published scheduler activation must be reported separately from source-level verification.

Proof-based installation revocation must be independent of session authentication
in the client transport as well as on the server.

**Why:** A shared authenticated transport can fail before issuing the request
when a session expires, even though the destination accepts a revocation proof.
That also prevents a sign-out flow that correctly waits for device cleanup.

**How to apply:** Keep revocation narrowly capability-only, exclude stale session
credentials, retain a timeout, and exercise the actual client transport with a
rejecting token source when changing sign-out or notification cleanup.

Do not globally switch Android push channel IDs when silencing notifications.
Only use a new channel after that installation has acknowledged creating it;
retain legacy delivery until then.

**Why:** Android preserves a channel's original sound policy. Reusing the old ID
does not reliably silence it, while sending a new ID to an older or not-yet-opened
installation risks losing visible alerts. The compatibility tradeoff is that
legacy Android notifications may remain audible until that device reconnects
with the updated app.

**How to apply:** Treat channel changes as per-installation capability migrations,
not an account-wide toggle. Preserve installation identity, consent and campaign
deduplication. State legacy/in-flight and physical-device limits explicitly.

## Account-first experience

The user wants everything attached to the account, not a particular registered
phone: “as long as you log into your own account on a phone, it'll automatically
save to your account information.” Riders should not worry about adding or
unadding phones.

Profile reminder enabling should simply offer opting in without telling riders
the specific reminder timing. The user chose a separate Garage service-alert
opt-in.

**Why:** The user asked for account-based use across phones and explicitly chose
independent Garage consent.

**How to apply:** Keep necessary installation identities, OS permissions and
offline backups as internal safety mechanisms, not a manual phone-management
workflow. Do not describe an unsynced route as already available in the account
on another phone. Do not silently couple Garage consent to ride encouragement.
An unavailable build, missing push setup or denied OS permission must not block
saving the account preference; report notification delivery separately.

Garage alerts are independent of the seasonal encouragement calendar. A service
campaign belongs to one bike/service cycle, not a consent revision or inactivity
period. Re-enabling consent must not replay accepted or uncertain deliveries;
only known-unsent cancellation may be revived for a still-valid cycle.

**Why:** The accepted scope requires at most one service alert per installation
per cycle, including opt-out/re-opt-in and delayed delivery during recording.

**How to apply:** Preserve cycle history across unrelated edits, preference
changes, token rotation and worker restarts. A service mark resets only that
service. Keep existing cumulative tracked-mile baselines distinct from odometer
readings or manufacturer service advice.

Apply native push capability checks to the entire notification lifecycle, not
just permission and token requests.

**Why:** In Expo SDK 58, Android Expo Go throws synchronously when subscribing to
remote push-token events. The legacy `executionEnvironment` check misclassified
an actual Expo Go session while Expo's native detector correctly identified it.
Mounting a listener alone can fail the app before any permission prompt.

**How to apply:** Use Expo's `isRunningInExpoGo()` detector, matching the SDK's own
restriction, rather than inferring Expo Go from legacy constants. Gate module
evaluation as well as registration and cleanup. Regression mocks must vary
native detection independently from legacy metadata, reject unsupported module
loads and throw on unsupported calls. Keep account preferences and ordinary app
navigation usable without native push support.

## Night-before event reminders

The user chose **7 PM where each phone currently is**, on the evening before the event,
with a **separate account-level Event reminders opt-in**. Going attendees are the
audience, across signed-in devices. Event reminders run year-round and stop for
withdrawn RSVPs or cancelled events.

**Why:** The user explicitly selected these defaults. The global UTC calendar
and winter exclusions were chosen for riding encouragement, not event plans.

**How to apply:** Do not tie event consent to ride/Garage consent, replace it with
per-event opt-ins, or apply winter suppression. For timed events, use the
recipient's calendar date for the start instant and subtract a calendar day,
not 24 elapsed hours. Preserve the advertised event schedule. Each phone reports
its OS timezone when it opens/reconnects; do not promise to detect travel without
a check-in, add background discovery GPS, or replay accepted reminders on travel.
