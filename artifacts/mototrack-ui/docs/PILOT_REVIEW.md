# First-five review

Implemented: Logo, Buttons, Chips, Cards, Inputs. Remaining catalog deliberately
not built until review. No mobile app migration or native adapters yet.

## Verification
Production preview build and package TypeScript check passed. Desktop1440 and
phone390 screenshots showed no layout breakage. Direct Chromium checks passed
for exact palette/mark geometry, matching light/dark roles, actual loaded fonts,
48px targets/28px button padding, keyboard activation/focus, disabled/loading
states, composed links, editable input/error association, chip selection,
light mark colors and mobile navigation. No app accounts or ride data were used.
The repeatable check is `scripts/check-pilot.mjs`; it expects the managed preview
running and a local headless Chromium debugging endpoint on port9223.

For isolated shared **React Native** control checks (rather than the web
primitives above), run `pnpm --filter @workspace/mototrack-ui run test:native`
from the repository root. See [native-controls-checks.md](native-controls-checks.md)
for coverage and the DOM/device verification boundary.

Only the supplied palette and three font families are used. Additional named
metrics describe reference-page layout and supplied geometry, not new visual
brand choices. The 28px button padding is the user-approved spacing exception.

Contrast exceptions: orange-dark/chalk 4.11:1, orange/chalk 2.79:1,
teal/chalk 1.59:1. Those combinations must not be used for small body text.
The derived light reference uses asphalt body text and an asphalt outer focus
ring; dark uses the exact teal ring. Light app mode is not added.

The live app's old appearance controls will be replaced by fixed branding
during migration, not during this isolated pilot. Ride recording, visibility,
notifications, authentication, quotas and navigation are unchanged here.
