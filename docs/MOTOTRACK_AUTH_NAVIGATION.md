# Authentication return navigation

## Policy

Successful authentication queues one destination-aware `dismissTo` operation.
It returns to an existing destination or replaces the current screen if the
destination is absent. It does not inspect `canDismiss` and then enqueue
`dismissAll` followed by `replace`.

Account changes can remount the root navigator through the existing identity
bridge. A prior dismissibility check is not a guarantee that `POP_TO_TOP` can
be handled when the queued action runs against the remounted stack.

The root declares login, registration and password-reset routes as available
while signed out, while the session is loading or while required session tasks
remain. Once authentication is complete, those routes are removed from stack
history. Merely replacing the final reset screen would otherwise leave earlier
login/reset screens behind it, especially on direct links without a Home entry.

Home remains public. MFA remains accessible because the same route also serves
signed-in security settings. No credential verification, provider configuration,
API authorization, identity bridge, recording or account-data cleanup changed.

All existing completion paths use the shared callback, including Google session
activation. Required session tasks return before decorating or navigating.
Duplicate completions for the same session ID do not overwrite a consumed custom
return destination with Home. A synchronous navigation failure preserves the
return path for retry. Existing return-path sanitization is retained.

On web, an absolute Clerk-decorated completion URL uses `location.replace`,
preserving the SDK's URL decoration without retaining the completed auth page
as the current browser history entry.

## Regression checks

```sh
pnpm --filter @workspace/scripts run test:auth-navigation
pnpm --filter @workspace/redline run typecheck
```

The focused suite has 27 checks. It evaluates the actual shared callback and
root navigator declaration with isolated UI/auth ports, and uses the installed
Expo Router stack reducer rather than an invented history reducer.

Coverage includes a negative control reproducing unhandled `POP_TO_TOP` on a
single-screen stack; root, tab, direct-link, reset, MFA, already-changed and
not-yet-mounted scenarios; cleanup and Back history; required session tasks;
duplicate completion; retry after queue failure; redirect sanitization; decorated
web URLs; Google callback wiring; and shared finalization in all auth screens.
The broader ride regression runner also includes this suite.

The isolated tests do not render the native navigator or authenticate with real
passwords, email codes, Google or MFA. The test's href-to-root-route adapter is
explicitly isolated; full native path resolution is not claimed from it.
JavaScript compilation is likewise not an Expo Go gesture or SSO callback test.

## Verification on November 27, 2026

- All 27 focused regressions and the app TypeScript check passed.
- Complete, non-lazy iOS and Android JavaScript bundles compiled successfully,
  sequentially, after the browser session finished.
- On the normal web-preview host, a programmatically authenticated Clerk fixture
  was redirected to Home from all four protected auth URLs. No completed auth
  forms, page errors or `POP_TO_TOP` warnings appeared. The Back checks did not
  reopen auth forms, but the known blank-content/bundling state limited the final
  screen assertion; one intermediate URL was still the forgot-password path
  while content was blank.
- The Expo-host signed-out login screen rendered in the browser check. The
  screenshot tool's shorter capture caught the existing bundling placeholder.
  Its separate origin did not receive the helper's authenticated session, so
  signed-in Expo-origin browser behavior was not verified.
- A single generated development fixture account was reused for the browser
  check; the test context's cookies were cleared afterwards. The helper did not
  offer fixture-account deletion. No rides or events were created.

These results do not claim physical Expo Go Back gestures, real credential
finalization, native SSO, email verification or MFA entry were exercised.
