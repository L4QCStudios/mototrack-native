# Ride cheers and comment notifications

## Rider experience

- New cheers and comments by another account create an item in the ride owner's
  existing Profile → Activity list. Tapping it opens that ride and marks the
  item read for its owner.
- Activity refreshes every 20 seconds while that screen is focused and the app
  is in the foreground. Other screens do not start this polling.
- The existing native push queue also receives the alert. On a supported
  installed build with a registered, authorized notification installation,
  tapping it opens the ride. Signed-out taps wait for the matching account;
  another signed-in account cannot open the original owner's notification.
- No new automatic permission prompt, audio playback or location tracking was
  introduced. Native alerts use the existing silent presentation/channel.

## Privacy and duplicate handling

Reaction creation retains the server's existing ride visibility and blocking
checks. The reaction and notification are committed together; failed writes
cannot leave an alert for an unsaved reaction. The actor's identity comes from
the authenticated account, not a submitted author name.

Self-reactions do not notify. A cheer can notify at most once for that
actor/ride pair; undoing and re-adding it does not repeatedly alert the owner.
Each newly created comment can notify once; editing it does not notify again.
Removed comments/cheers and deleted rides are excluded from Activity and
checked again before push dispatch. Blocking clears notifications between the
two accounts. An alert already accepted by a push provider cannot be recalled.

Bodies identify the actor and action but omit comment text, ride titles and
route/location data. Message templates cover the 35 supported account
languages and are selected using the recipient's language at creation time.
This does not constitute native-speaker approval of the translations.

## Verification and limits

Focused verification covers cross-account receipt, read ownership, self-actions,
duplicates, editing/removal, blocking, deleted-ride dispatch preflight,
language coverage, native route validation and silent foreground presentation.
The tests use isolated account fixtures and do not send real push messages.

In-app Activity works without native push support. Expo Go does not establish
real remote delivery. Production credentials, a running notification worker,
permissions and installed-device delivery still need independent verification;
this feature does not certify them or enable a notification campaign.
