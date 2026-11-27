# Native press/release regression

Run:

```sh
node --test artifacts/redline/components/native-press-regression.test.cjs
pnpm --filter @workspace/redline run typecheck
pnpm --filter @workspace/mototrack-ui run typecheck
```

The focused suite loads the actual shared Button/Card/Panel/CutBox and the
Home/Events action definitions. It uses the installed React Native Fabric
attribute diff, transform processor, style flattener and deep differ in
development mode. A negative control reproduces the reported `forEach` failure
when a pressed translation becomes an explicit `undefined`.

The fixed controls retain resting identity transforms. Pressable cards still
restore caller-supplied transforms and keep existing focus styling. No tokens,
haptics, navigation actions, authentication or recording behavior changed.

Eight checks cover repeated presses/releases, cancellation-style transitions,
focus changes, loading/disabling a held button, card aliases, caller transforms,
Home's guest sign-in route and the guest/signed-in event-planning action.

## Evidence limits

The component/screen harness isolates rendering hooks, haptics, routing and data.
It tests JavaScript styles and handlers, not physical gesture delivery, an
authenticated Clerk session, full event submission or UIKit/Fabric mounting.
Cancelled-press checks exercise release styling without dispatching activation.
Disabled/loading checks assert the native disabled prop rather than bypassing
Pressable to call its handler.

Native JavaScript compilation is an additional import/syntax check, not a phone
test. Browser snapshots reached Expo's login-route bundling fallback, so no
successful browser interaction is claimed. Physical iOS/Android confirmation
remains part of the existing account/GPS
release checks. After updating, reload a previously crashed native session once
to clear its existing error screen.
