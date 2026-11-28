# Night-before event reminders

Profile → **Event reminders** is a separate account opt-in, **off by default**.
The event detail page links to these settings after an RSVP. Going to an event
does not silently opt the account in or trigger an OS permission prompt.

- Scheduled for **7 PM in the event's timezone on the preceding calendar day**.
  DST and the worker/phone timezone do not change that calendar calculation.
- Year-round, independent of winter encouragement exclusions and Garage consent.
- Only Going attendees receive reminders, across their signed-in, permitted
  installations. Late RSVPs/opt-ins can receive them later that evening.
- The eligible window ends at midnight in the event's timezone; a delayed run
  does not send a stale “tomorrow” notification the next morning.
- Each event/local date has one durable campaign. Accepted or uncertain sends
  are not replayed on rejoining, re-enabling, token rotation or worker retries.
  A newly signed-in installation can receive its own delivery that evening.
- Immediately before sending, the dispatcher rechecks consent, RSVP, the event's
  current date/time and existence, blocks and installation ownership. Event and
  RSVP row locks serialize edits/withdrawal with the bounded push request.
  Deleting the event is its cancellation mechanism. A changed event date gets
  its own night-before campaign; current details replace stale unsent content.
- Recording/paused accounts defer reminders, within the same expiry window.
  Pushes and foreground presentation retain the existing silent/music-safe policy.
- Taps open the specific event through normal sign-in. A different account never
  opens the previous account's event notification.

## Delivery prerequisites

Uses the existing **finite reminder worker**, not a foreground app timer:
`node artifacts/api-server/dist/reminders-worker.mjs`.
Keep the independent scheduled job at `*/15 * * * *` (UTC); the worker evaluates
event timezones itself. See `docs/RIDE_REMINDERS.md` for native push credentials,
the real Expo project ID, scheduler/database binding, dispatch enablement and
receipt handling. This change does not publish or activate a production worker.

Web preview and Expo Go can save the preference, but cannot demonstrate remote
native push delivery. Production dispatch must remain disabled until the
native push setup and real-device delivery checks are complete. An already
accepted/delivered notification cannot be recalled after an RSVP withdrawal or
event change, and OS delivery timing is not guaranteed.
