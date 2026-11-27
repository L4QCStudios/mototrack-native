# MotoTrack app tour

## Rider experience

- Six short steps introduce Home, Record, saving, Feed, Events and
  Garage/Profile. Back, Next, Skip and Finish are explicit.
- Open section pauses the guide and navigates to the real section. Continue app
  tour resumes that step without starting recording or creating sample content.
- Profile includes **Replay app tour** for signed-in riders.
- Points means GPS samples, not rewards, money, achievements or credits.
  Stationary samples are not evidence of distance traveled.
- Ordinary recording does not require a garage bike. Event bike invitations
  are advisory in the current implementation, not a server-enforced RSVP gate.
  Linking to someone else's event requires an RSVP; linking a group requires
  joining/confirmation.

## Persistence and eligibility

The explicit development schema change adds `redline_users.app_tour_status`.
Its default, `not_offered`, preserves existing accounts, including accounts with
no rides or bikes. Only new app-user provisioning after Clerk authentication
sets `pending`; email and supported social sign-in share that path. There is
no startup migration, privacy backfill or device-global onboarding boolean.
Automatic offers wait for a foreground status refresh to finish, rather than
opening from a cached pending state that another device may have completed.

The contract-first `GET/PATCH /api/redline/app-tour` API uses generated clients
and validation. Complete and Skip persist for the authenticated account.
Updates include the expected owner to reject a late old-account request after
a cookie/token switch. Repeating a choice is safe; a late Skip never downgrades
an already completed tour.

Step progress is temporary until Complete/Skip. **Close for now** is explicitly
temporary and does not claim completion. If confirmation fails or exceeds
15 seconds, controls become available with an explanation and retry/temporary
close choices. A failed/lost response does not prove that the server did not
commit the choice.

## Readiness and safety

Automatic presentation waits for completed Clerk session tasks, matching app
data and rider profile, root navigation, recording recovery, foreground state
and the branded startup handoff. It only opens on the main sections/Profile.
Active, paused and finished-but-unsaved recordings, edited recording details,
edited Profile fields, other sheets and the interstitial take precedence.
iOS sheets remain blockers until their native dismissal callback.

The general guide never grants social consent, asks for tracking permissions,
starts a ride, sends a notification or writes sample entities. The separate
automatic privacy sheet is deferred for the session in which the guide was
introduced; its explicit Privacy page and Profile CTA remain available.

Home now checks existing location permission without asking on mount. Its
optional **Use my location** action requests access explicitly; tracking still
has its own Start/explainer flow.

The native modal has no animation, uses shared MotoTrack components/tokens,
scrolls on small screens, labels progress and actions, supports accessibility
escape, and announces steps for iOS VoiceOver. Actual OS screen-reader behavior
and physical Expo Go gestures require device evidence; native JavaScript
compilation alone does not prove those behaviors.

## Verification

- `pnpm --filter @workspace/scripts run test:app-tour`: 20 controller/component
  checks and 8 API checks. Includes legacy/new accounts, ownership, persistence,
  skip/finish/replay, restart/switching, failed and hanging confirmation, overlay
  priority, safe exploration and passive Home permission behavior.
- The existing navigation and event-form suites passed 65 checks.
- Generated workspace declarations, app TypeScript and server TypeScript passed.
- Complete iOS and Android JavaScript bundles compiled sequentially.
- One authenticated browser pass on the normal workspace preview origin passed:
  existing-account exclusion, fresh-account automatic offer, a rejected
  pre-dispatch save with temporary close/reoffer, persisted Skip across reload,
  Profile replay, Back/Next, actual Record navigation/Continue, Finish and
  completed-state reload. No recording or sample entities were created and no
  privacy state was changed.
- The 375px journey rendered cleanly, and Profile had no horizontal overflow
  at 320px. The 320px Record measurement coincided with a development bundling
  overlay, so it is not strong visual evidence for that page.
- The browser confirmed the Feed step label but its body-copy probe ran after
  leaving that step; content accuracy was checked in source/regressions instead.
- One isolated development Clerk fixture remains completed because the testing
  helper cannot delete it. Test fetch wrappers and browser cookies were cleared.
- A one-time browser resource 503 was not identified; it did not prevent the
  completed journey. Physical Expo Go, OS screen-reader behavior and background
  tracking were not tested by this task.
