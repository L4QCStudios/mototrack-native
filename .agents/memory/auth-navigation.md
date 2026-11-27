---
name: Authentication navigation lifecycle
description: Why completed-auth history uses destination-aware navigation and route guards.
---
Do not repair authentication redirects with a dismiss-all action followed by a
replacement, or by preventing identity-safe navigation remounts. Use one
destination-aware action and remove completed authentication routes declaratively.

**Why:** The user encountered an unhandled POP_TO_TOP after successful Expo Go
sign-in. Account transitions can remount navigation between a dismissibility
check and execution. Replacing only the last step also leaves older login/reset
steps in Back history when the destination was never visited.

**How to apply:** Preserve required-session-task handling and the identity
bridge's isolation during auth and tour work. Keep the shared MFA/security route
available to signed-in riders rather than treating every authentication-looking
route as signed-out-only. Distinguish reducer/port tests from native verification.

The programmatic Clerk browser-test helper establishes its session on the normal
workspace preview origin, not the separate Expo origin.

**Why:** A signed-in helper session rendered the app on the normal preview host
while the Expo host remained a guest; transferring cookies did not establish an
Expo-origin session. Treating that guest page as a guard failure is misleading.

**How to apply:** Check browser-only guards on the helper-authenticated preview
origin when it serves the same app. Report the separate-origin and native gaps;
do not transfer session cookies between origins or claim native login coverage.
