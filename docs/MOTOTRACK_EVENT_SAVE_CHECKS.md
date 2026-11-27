# Group-ride event saving

## Reproduction and changes

The original form retained a title entered through its controlled handler, but
entering `11/27/2026` failed the ISO-only regular expression and displayed
“Give the ride a title and a date.” No create request was made. Repeating the
isolated form check with `2026-11-27` submitted the correct title and date.
This demonstrates misleading format validation, not proof of a native input
dropping text.

The original suggested date also used UTC: at `2026-11-28T01:30:00Z`,
Denver's local date was November 27 but the first suggestion was November 28.

The existing form now:

- Labels and explains `YYYY-MM-DD`, with separate inline title/date feedback and
  the same specific error near Save. Slash dates are rejected rather than guessed.
- Checks real calendar dates against the same validation used for event windows.
- Shows full-date suggestions calculated in the selected event time zone, using
  calendar-day increments across DST, month and year boundaries.
- Mirrors received edits synchronously so a Save callback cannot submit an older
  render's title/date. Shared design-system inputs and keyboard wrappers did not
  change.
- Prevents duplicate submissions, further edits and dismissal while saving.
- Preserves an unsaved draft when closed or when the server fails. Successful
  creation clears the draft and closes after the existing awaited collection
  refresh. No new navigation or event feature was added.
- Retains explicit time-zone validation, paired start/end requirements, ordering,
  and rejection of nonexistent or repeated DST times. Those specific local
  validation messages are now displayed instead of being reduced to a generic
  server-error fallback.
- Keeps event details and RSVP as sibling click targets. The browser check exposed
  the previous RSVP button nested inside the clickable card's button, producing
  a hydration error. Only this event-list composition changed, not shared cards.

## Automated evidence

```sh
pnpm --filter @workspace/scripts run test:event-form
pnpm --filter @workspace/scripts exec tsx --test ../artifacts/redline/lib/social-client.test.ts
pnpm --filter @workspace/redline run typecheck
```

The 24 focused checks exercise the actual form, actual shared Field forwarding,
and existing mutation wrapper with isolated React/native/network ports. They cover
manual and suggested dates, field errors, final edits before another render,
keyboard blur forwarding, cancellation, retry, pending locks, success reset,
calendar suggestions, event windows and awaiting collection invalidation.
They also verify that detail navigation cannot contain the RSVP target.
The existing five client checks also pass, including their timezone/DST cases.

These are not physical iOS/Android keyboard or gesture tests. The form's latest
edit guard is covered independently of whether a specific phone reproduces a
render-timing issue.

## Browser and native compilation evidence

On November 27, 2026, the authenticated browser journey verified empty/invalid
feedback, suggested/manual dates, the final edited title and date in the saved
event, automatic list refresh, the detail page and a blank form after success.
A deterministic rejection before dispatch verified that a genuine failed
mutation leaves the sheet and entered values intact with a connection error.
The corrected list/detail navigation produced no nested-button or hydration
errors on reload.

The first attempted failure simulation used a request abort but a successful
server create still occurred; it was not evidence of a failed mutation or proof
of automatic replay. No transport retry was found in the fetcher or mutation.
The browser follow-up rejected before invoking fetch and confirmed no server
write. Both successful fixture events were deleted by their exact owned IDs and
verified absent. Test interception was restored and cookies cleared; the reused
Clerk development fixture account remains.

Both complete, non-lazy iOS and Android JavaScript bundles compiled successfully,
sequentially after browser testing. The short unauthenticated Expo-origin capture
still caught the pre-existing blank-preview state; the signed-in normal-preview
journey above verified the actual form. Physical Expo Go keyboard/gesture
interaction remains unverified.
