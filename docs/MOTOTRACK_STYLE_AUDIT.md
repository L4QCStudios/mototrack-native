# MotoTrack visual migration: pre-edit audit

## Scope and method

Scanned the existing mobile product's app, components, constants, hooks and lib
source trees before making rebrand changes. The inventory below lists every
source file where the scan found literal color values, typography properties,
spacing or corner radii. Counts refer to literal occurrences, not unique values.
Typography includes font size, weight, line height and letter spacing, not just
font-family names. Dynamic sizes and inherited shared styles also need review
during migration.

The API and stored ride data are outside this visual migration. The separate
Canvas sandbox is not a product screen and must not be restyled as part of the
mobile app. Existing retired Roads/Discovery sources appear in this audit but
must remain unavailable in the current product phase.

The completed ride-reminder feature is included in the inventory.
The initial inventory was taken before rebrand changes.

## Files with hardcoded visual values

Paths below are relative to `artifacts/redline/`.

| Screen / component | Colors | Typography | Spacing | Radii |
| --- | ---: | ---: | ---: | ---: |
| `app/(tabs)/_layout.tsx` | — | 2 | 1 | — |
| `app/(tabs)/events.tsx` | — | 1 | 6 | — |
| `app/(tabs)/feed.tsx` | — | — | 8 | — |
| `app/(tabs)/garage.tsx` | — | 2 | 12 | — |
| `app/(tabs)/index.tsx` | — | 3 | 22 | 1 |
| `app/(tabs)/record.tsx` | — | 2 | 21 | 1 |
| `app/(tabs)/roads.tsx` (retired) | — | 2 | 15 | — |
| `app/discovery.tsx` (retired) | — | 4 | 15 | — |
| `app/friends.tsx` | — | 2 | 10 | — |
| `app/login.tsx` | — | — | 1 | — |
| `app/mfa.tsx` | — | 1 | 2 | — |
| `app/profile.tsx` | — | 2 | 8 | — |
| `app/register.tsx` | — | 3 | 1 | — |
| `app/riders/[riderId].tsx` | — | 1 | 7 | — |
| `app/riders/add.tsx` | — | — | 2 | — |
| `app/rides/[rideId].tsx` | — | 3 | 10 | — |
| `app/roads/[roadId].tsx` (retired) | — | — | 12 | — |
| `app/stats.tsx` | — | 2 | 9 | — |
| `app/upgrade.tsx` | — | — | 11 | — |
| `components/ErrorFallback.tsx` | 2 | 11 | 9 | 5 |
| `components/RideReminderSettings.tsx` | — | — | 1 | — |
| `components/Sheet.tsx` | — | 2 | 10 | 2 |
| `components/auth.tsx` | — | 2 | 10 | — |
| `components/crew.tsx` | — | 1 | 7 | — |
| `components/discovery.tsx` (retired) | — | 5 | 18 | — |
| `components/forms.tsx` | — | — | 5 | — |
| `components/rides.tsx` | — | 4 | 22 | 1 |
| `components/ui.tsx` | 2 | 26 | 44 | 9 |
| `components/usage.tsx` | — | 1 | 7 | — |
| `constants/colors.ts` | 29 | See font definitions | — | See base radius |

**30 files** contain directly detected literal visual values. The remaining
screen/component files still need an inherited-style check; absence from this
table does not mean they should keep the old brand.

### Additional shared configuration and asset work

- `app/_layout.tsx`: replace the old font loading and navigation-theme wiring
  with source-backed MotoTrack fonts/tokens; keep provider order, authentication,
  recording lifecycle, usage rules and reminders unchanged.
- `lib/theme.tsx` and `hooks/useColors.ts`: reconcile persisted appearance
  preferences with the requested fixed brand. This is a visible behavior
  conflict, not merely a color replacement.
- `constants/colors.ts`: replace legacy font-family names, old accent palettes
  and the base radius with a compatibility layer backed by central tokens.
- `components/ui.tsx`: shared typography, panels, buttons, inputs, chips,
  telemetry, navigation chrome, branding and feedback need centralization;
  restyling must preserve their public behavior and callbacks.
- `app.json`, `assets/images/`, header/auth/empty/loading branding: update the
  display name and assets without changing the app's identity, deep-link scheme,
  existing route names, API paths, permissions or saved-data keys.
- Web document metadata, manifest and icon variants need the requested MotoTrack
  treatment. Do not introduce offline behavior or new navigation flows.
- Add the explicitly requested `/design-system` reference route after the shared
  system is ready; do not repurpose any existing screen.

## Source-backed component rollout

Use the attached MotoTrack brief as the visual authority, not the existing lime
palette. Preserve application behavior while restyling.

1. Foundations and a first preview: exact logo, buttons, chips, cards and inputs.
   Keep the requested fonts, colors, permitted spacing, radii, 48-pixel controls
   and visible focus states together for review.
2. Navigation, ride-card composition, maps/telemetry, feedback and loading/empty
   states; preserve controlled state, events and accessibility.
3. Apply the reviewed shared system to all existing screens, including account,
   security, reminder, upgrade and error surfaces. Keep retired routes retired.
4. Replace app assets and metadata, add the in-app reference page, and audit
   remaining literal values, contrast, touch targets and exceptions.

Do not migrate the app onto an incomplete shared component catalog. The preview
must distinguish implemented components from those still awaiting their turn.

## Confirmed decisions

### Existing appearance customization versus a fixed brand

Profile currently lets riders select an accent color and a header icon. The
brief simultaneously requires one fixed palette/logo and no functionality
changes. Removing the choices would remove an existing appearance feature;
retaining the current choices would be an exception to the fixed-brand rules.
The user chose **fixed MotoTrack branding**. Replace the appearance controls;
preserve unrelated profile settings and do not delete stored appearance data.

### Spacing conflict within the supplied brief

The allowed spacing scale is **4, 8, 12, 16, 24, 32**, but the primary-button
specification requests **28-pixel horizontal padding**. Either use the nearest
permitted token (24) or explicitly authorize the component-specific exception.
The user chose **component-specific spacing exceptions**. Retain 28-pixel button
padding as a named component token. The ride-card's stated 26-pixel statistic is
also a named component type token, not an inline magic number.

### Dark-first and contrast

The current app is dark-only in practice; both existing color-mode objects use
the same palette, and there is no light-mode switch to preserve. Keep the app
dark rather than inventing a new theme feature.

The supplied orange-dark on chalk measures **4.11:1**, below the 4.5:1 body-text
requirement; teal on chalk measures **1.59:1**. Any derived light reference
preview must not claim those combinations pass body-text AA. Keep readable
asphalt body text and restrict those colors to suitable graphics/large text, or
obtain approval before changing the supplied palette.

Orange-filled actions with asphalt text measure **5.81:1**; teal-filled live
indicators with asphalt text measure **10.20:1**. These satisfy the requested
foreground rule in the dark-first system.
