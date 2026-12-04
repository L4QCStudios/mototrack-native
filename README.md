# MotoTrack Native

The standalone MotoTrack Expo app. The application uses Expo Router: screens and layouts live in `app/`, and the custom entry in `index.js` registers the background ride recorder before mounting the router. There is intentionally no `App.tsx` because Expo Router owns the root component.

## Setup

1. Install Node.js and pnpm 10.26.1.
2. Run `pnpm install`.
3. Copy `.env.example` to `.env` and set the API domain, Clerk publishable key, and Android Maps key. Do not commit `.env`.
4. Run `pnpm start`, then open the project with a compatible Expo client or native development build.

Android package ID remains `com.l4qcstudios.mototrack`; the app's configured Android version code is 4. Background GPS recording requires an installed native build with OS location permissions; Expo Go and force-quit behavior are limited by the platform.

The generated API client, language catalog, and native UI primitives required by the app are stored under `lib/`. The separate `artifacts/mototrack-ui` design-system artifact is not part of this repository. The API server itself remains a separate service and must be reachable at `EXPO_PUBLIC_DOMAIN`.

## Checks

- `pnpm typecheck` checks the standalone client.
- `pnpm test` runs client and config-plugin regression tests. Server-only validation checks remain in the original backend project and are not copied into this mobile-only repository.
- `pnpm export:android` checks that Metro can produce the Android JavaScript bundle; this is not a signed Android App Bundle or a store release.

Some retained feature documentation describes commands from the original monorepo. Use the standalone commands above in this repository. The `scripts/build.js` and `server/` files are retained Replit web-hosting references, not the native build entry.
