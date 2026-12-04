# Usage leaderboard

The Profile card opens app-wide **Recorded rides** and **Events led** rankings.
Joining is account-scoped, off by default and limited to adult profiles with a
known birth date. Only display name, avatar, rank and earned count appear.
Monthly periods use the UTC calendar; equal counts share a competition rank.
Blocking hides the blocked profile, but never changes the global rank.

## What counts

- Rides use the existing server-computed social eligibility: at least 0.5 mile,
  two minutes and a 5 mph average from usable GPS. The speed is a minimum
  qualification, never a scoring multiplier. Manual statistics cannot qualify.
- Overlapping qualifying recordings form one session, including duplicate IDs
  replayed with the same timestamps. Calendar filtering happens after deduplication.
- Events need explicit start/end instants and must have finished. The organizer
  and another account must save eligible rides linked to that event. The event
  and attendee's RSVP must predate their recordings, preventing retroactive
  creation and RSVP-only claims.
- Corroboration requires at least two minutes and 70% of overlapping time riding
  within 100 metres, moving in a similar direction, during the scheduled window.
  Unknown accuracy and gaps exceeding ten seconds are not matching evidence.
  Identical copied GPS samples are not independent corroboration.
- Overlapping event claims by the same organizer count once.
- No points for speed, distance, purchases or a paid-plan boost. Existing ride
  credits and Free/Pro permissions are unchanged.

## Verification, privacy and retention

Saving or relinking a recording queues bounded server-side verification on the
existing social worker. Opening the leaderboard can also drain a small batch.
Work is paginated and retryable; generation guards protect concurrent uploads.
No phone-side polling, new GPS subscriptions, or new native dependencies.

The durable ledger stores ride references, source revisions, schedule snapshots
and overlap totals, not copied GPS coordinates. Valid existing proofs survive
normal 90-day raw GPS cleanup. Legacy events without retained verifiable GPS
cannot be awarded retroactively.

Rankings recheck current sources: deleting rides/events, unlinking a recording,
changing GPS or the schedule, removing the attendee's RSVP, or blocking the
corroborating participant can revoke credit. Opt-outs and age eligibility are
applied on each read. Public route audiences do not change.

This is GPS corroboration, **not cryptographic proof** of distinct humans.
Fabricated or deliberately shifted GPS and colluding accounts cannot be ruled
out solely by client-recorded tracks. Do not describe the leaderboard as
fraud-proof or use these counts for financial rewards without stronger controls.
