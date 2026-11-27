# Consuming MotoTrack Design System in web apps

Read `artifacts/mototrack-ui/docs/AGENTS.md` first. This guide covers
React/Vite and other shadcn/Tailwind web consumers. If the app already contains
a local theme or component library, also read
`artifacts/mototrack-ui/docs/migrating-web.md` before writing UI.

## Theme

Import this package's theme once from the app's main CSS:

```css
@import "@workspace/mototrack-ui/styles.css";
```

`styles.css` already imports Tailwind, its plugins, and this package's token
theme. It also registers this package's component sources. Do not add a separate
Tailwind import or a `node_modules` source path in a Tailwind v4 consumer.
Tailwind v3 consumers keep their existing `@tailwind` directives and add
`node_modules/@workspace/mototrack-ui/src/components` to `content`.

## Components and helpers

Import every provided primitive and `cn` directly from this package:

```tsx
import { Button } from "@workspace/mototrack-ui/components/ui/button";
import { RideCard } from "@workspace/mototrack-ui/components/ui/ride-card";
import { Alert } from "@workspace/mototrack-ui/components/ui/alert";
import { cn } from "@workspace/mototrack-ui/lib/utils";
```

Shipped web exports under `components/ui/`: `logo` (Logo), `button` (Button),
`chip` (Chip), `card` (Card and parts), `input` (Input), `ride-card` (RideCard),
`tab-bar` (TabBar), `route-preview` (RoutePreview, RouteLine), `telemetry-chart`
(TelemetryChart), `empty-state` (EmptyState), `loading` (Skeleton, Spinner,
LoadingRegion) and `alert` (Alert). Route geometry helpers live at
`lib/route-geometry`. There is no packaged toast; use `Alert` for feedback.

Use the package component whenever it provides the required family. Keep
product-specific compositions in the app, but compose them from package
primitives rather than recreating those primitives locally.

## Verify

After wiring the workspace dependency, import and render
`@workspace/mototrack-ui/components/ui/button`. Run the app's typecheck
and dev server. The import must resolve and the Button must use this package's
theme before broader UI work begins.

## Ongoing rules

- Keep one source of theme variables.
- Import package-provided primitives and helpers from the package path.
- Add reusable product-agnostic components to this package first.
- For a non-shadcn app, use the tokens as the source of truth and adapt existing
  components to the token CSS variables without copying token values.
