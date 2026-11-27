# MotoTrack rebrand report: artifacts/redline

## Done
- All screens import controls from `@workspace/mototrack-ui/components/native/*`. Local generic ui has been removed, and `components/ui.tsx` is now app-only.
- Deleted `constants/colors.ts` and `hooks/useColors.ts`. The root layout uses `useDesignSystemFonts`. Provider and auth order is unchanged.
- The Accent/Icon selectors were removed from Profile and replaced by a `/styleguide` link. The `redline.settings` data is still parsed and kept.
- ScreenTop, auth, the error fallback, loading and empty states use the shared `Logo`.
- The feed RideCard uses `RideCardFrame`, `RideTitle`, `RideRoute` and `RideStats`. Real cheers, photo and navigation still work.
- The route views use the tile-less `RoutePreview`, with no Roads layer.
- Visible "Redline"/"REDLINE" copy is now MotoTrack. This includes share copy, QR copy and settings messages. IDs, functions (`useRedline`), the URL scheme and storage keys are unchanged.
- The focus ring (`useFocusRing`) is applied in Button, IconButton, Chip and pressable cards.
- Added the `component.tab-bar-height` token (64) and `C.scrim`.

## Checks run
- `npx tsc --noEmit` passes in both artifacts/redline and artifacts/mototrack-ui.
- Source scan of app/components/lib/hooks finds no hex values, numeric fontSize/borderRadius/padding/margin/gap/width/height, lineHeight, letterSpacing, `useColors` or `constants/colors`.
- The web component reference builds successfully using its managed `PORT` and `BASE_PATH`.
- Both iOS and Android production-mode Metro JavaScript bundles returned HTTP200 and passed JavaScript syntax checks.
- A fictional account's Profile form was edited, saved, reloaded and verified against the API; original values were then restored. The design-system link worked, the removed appearance pickers were absent, and no horizontal overflow was found at390px.
- Guest Home and the web catalog were visually reviewed. No application errors were observed; development-only Clerk and headless graphics warnings remain.
- Physical iOS/Android hardware, release binaries, background GPS and live push delivery were not exercised by this visual rebrand.

## Final refinements
- Input labels use the shared14px Label; input text uses the body16/24 style. Interactive chips and cards have minimum48px targets.
- Photo-library/camera tiles now size naturally around their labels with shared padding, fixing the crowded48px tile. Their upload handlers and photo access are unchanged.
- Legacy `Panel glow` remains an accepted prop but does not create glow or orange framing; surfaces use the standard border, reserving orange for actions and active controls.
- The app icon, splash mark, favicon, PWA icons, Apple touch icon and metadata use MotoTrack. Native scheme, slug and route/API/storage identifiers remain unchanged.
- Brand asset generation is portable: copying into an Expo consumer requires an explicit directory argument. See the design system's `docs/brand-assets.md`.
- Synthetic application test rows were removed after the browser context closed. A fictional identity remains in the Clerk development tenant because the documented testing helper has no delete operation; no real account was touched.

## Touch-target audit (24 Pressables, all reviewed)
- Garage edit/primary/delete use `s.iconBtn` (48).
- Sheet close is now `IconButton`. Photo remove, library and camera tiles are 48 (`M.touch`/`M.emptyMark`).
- Map buttons are 48. Map attribution, rider-header link, login "Forgot password?"/"Create one" and register "Log in" have a `M.touch` min height and width.
- Road rating stars are 48 squares each.
- Feed cheer, crossed-rider rows, visibility rows, home recent rows, friends rows, discovery toggle and job rows have a `M.touch` min height.
- ScreenTop back and brand are 48.
- There are no nested buttons. All handlers are unchanged.

## Typography, colour and sizing
- All `Display` titles are now `Heading`: level 1 for screen titles, 3 for card titles, 2 for the Sheet title. No numeric values are rendered with Display or Heading.
- Ride values use `Mono` with separate lowercase `s.unit` units. This covers the friend code, leaderboard, stats, garage service and home rows.
- Recorded and discovered data uses teal (stat bars, discovered roads, the GPS position dot). Orange is for actions only.
- Discovery SVG text now uses `FONTS.bodySemi`/`FONTS.mono` at `T.caption.size`. The unregistered `Inter_500Medium` and the 8–10px sizes are gone.
- New avatar tokens: `component.avatar` (40), `avatar-small` (32) and `avatar-large` (64), exposed as `M.avatar*`. They are the defaults for the native and app Avatar.
- No shadows, elevation or rotated/cut geometry remain in the app. The only diagonal leftovers are inside the design-system logo.

## Exceptions (actual, remaining literal values)
- 28px button padding and the 26px ride stat are token-approved (see MOTOTRACK_STYLE_AUDIT.md).
- `maxWidth: 380` on the placeholder ad panels in `upgrade.tsx` and `usage.tsx`. There is no content-width token.
- Calculation and geometry constants (not spacing):
  - stats/feed/discovery bar minimums `Math.max(3|4|2, …)`;
  - the discovery pan step `Math.max(40, w*0.25)`;
  - SVG label offsets (y −3/13/−4) and scale-bar ticks;
  - map opacity values;
  - GPS/0.5 mi rules, timeouts and rounding.
- `TelemetryDial` keeps its default size of 230, with geometry inside the design system.
- iOS tab BlurView intensity 90 and NativeTabs styling are OS-owned.
- Styleguide sample route and chart coordinates.
