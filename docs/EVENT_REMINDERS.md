# Night-before event reminders

Profile → **Event reminders** is a separate account opt-in, **off by default**.
The event detail page links to these settings after an RSVP. Going to an event
does not silently opt the account in or trigger an OS permission prompt.

- Scheduled for **7 PM in each recipient phone's current reported timezone**.
  For timed events, convert the start instant to that phone's calendar date,
  then take the preceding calendar evening. Date-only legacy events use their
  advertised date in the phone's calendar. Use calendar subtraction, not 24 hours.
  The event's actual start/end instants and advertised timezone do not change.
- The phone reports its OS IANA timezone on foreground/reconnection/phase sync;
  opening the app after travelling updates future unsent reminders without
  background GPS. A server cannot detect a timezone change while a phone never
  reconnects. It uses the last reported timezone; users should leave automatic
  timezone enabled and open the app after travel. Unknown legacy phone zones
  receive no event reminders until refreshed, rather than guessing a home zone.
- Year-round, independent of winter encouragement exclusions and Garage consent.
- Only Going attendees receive reminders, across their signed-in, permitted
  installations. Late RSVPs/opt-ins can receive them later that evening.
- The eligible window ends at midnight in that phone's timezone; a delayed run
  does not send a stale “tomorrow” notification the next morning.
- Each advertised event occurrence has one durable campaign, independent of
  the recipient's timezone. Accepted or uncertain sends
  are not replayed on travel, rejoining, re-enabling, token rotation or worker retries.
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
each installation's timezone itself. See `docs/RIDE_REMINDERS.md` for native push credentials,
the real Expo project ID, scheduler/database binding, dispatch enablement and
receipt handling. This change does not publish or activate a production worker.

Web preview and Expo Go can save the preference, but cannot demonstrate remote
native push delivery. Production dispatch must remain disabled until the
native push setup and real-device delivery checks are complete. An already
accepted/delivered notification cannot be recalled after an RSVP withdrawal or
event change, and OS delivery timing is not guaranteed.
