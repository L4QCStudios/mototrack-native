# MotoTrack source-backed component catalog

Source: the user's MotoTrack specification, retained as `source-brief.md`.
Detailed family contracts are in `components/`. Source type: specification-seeded;
the supplied mark is user-owned. The stock scaffold is an implementation aid,
not permission to expose unrelated families or invent new styling.

| Family | Public export / planned export | Source | Dependencies | Chunk | Status |
| --- | --- | --- | --- | --- | --- |
| Logo | `ui/logo: Logo` | §3 | Tokens, Space Grotesk | 1 | pilot implemented |
| Buttons | `ui/button: Button` | §4 buttons | Tokens, Inter | 1 | pilot implemented |
| Chips | `ui/chip: Chip` | §4 chips | Tokens, Inter | 1 | pilot implemented |
| Cards | `ui/card: Card` and composition parts | §4 cards | Tokens | 1 | pilot implemented |
| Inputs | `ui/input: Input` | §4 inputs | Tokens, Inter | 1 | pilot implemented |
| Ride cards | `ui/ride-card: RideCard` | §4 ride card | Cards, route line, typography | 2 | implemented |
| Navigation | `ui/tab-bar: TabBar` | §4 tabs | Tokens, icons | 2 | implemented |
| Maps | `ui/route-preview: RoutePreview, RouteLine` | §4 maps | Tokens, `lib/route-geometry` | 2 | implemented (web) |
| Charts | `ui/telemetry-chart: TelemetryChart` | §4 charts | Tokens, mono | 2 | implemented (web) |
| Empty states | `ui/empty-state: EmptyState` | §4 empty states | Logo, Buttons | 3 | implemented (web) |
| Loading | `ui/loading: Skeleton, Spinner, LoadingRegion` | §4 loading | Tokens | 3 | implemented (web) |
| Alerts | `ui/alert: Alert` | §4 feedback | Tokens, Buttons, Lucide | 3 | implemented (web) |

Ranking follows the source's brand importance and component order. All three chunks are implemented for web. Foundations and documentation are not
counted as component families. Each family has one registry entry. Native adapters (`src/components/native/`): logo, button, chip, input, card,
typography, avatar, ride-card, tab-bar, route-preview, telemetry-chart,
empty-state, loading, alert, layout, plus theme/haptics. Expo app migration is
pending.

Retention: exact mark in `logos/logo-mark.svg`, generated from the original
geometry retained in the token source; colors, type and spacing retained in
`tokens.json`; source contracts below retain the supplied design rules.
