import { lazy, type ComponentType } from "react";
import { OverviewPage, ColorsPage, FontsPage, LayoutPage, ContentPage } from "./foundations";
export type PreviewEntry = { id: string; name: string; description: string; Page: ComponentType };
export type NavGroup = { name: string; entries: PreviewEntry[] };
export const DESIGN_SYSTEM = {
  title: "MotoTrack Design System",
  description: "Precise controls for riders. Orange means act. Teal means live.",
};
export const OVERVIEW_ENTRY: PreviewEntry = { id: "overview", name: "Overview", description: "The complete web component catalog. Mobile adoption is in progress.", Page: OverviewPage };
export const NAV_GROUPS: NavGroup[] = [
  { name: "Brand", entries: [{ id: "brand-logo", name: "Logo", description: "The exact M-route mark and wordmark.", Page: lazy(() => import("./demos/logo")) }] },
  { name: "Colors", entries: [{ id: "colors-palette", name: "Palette & roles", description: "Eleven supplied colors. No additions.", Page: ColorsPage }] },
  { name: "Fonts", entries: [{ id: "fonts-type", name: "Type & ride data", description: "Space Grotesk, Inter and JetBrains Mono.", Page: FontsPage }] },
  { name: "Layout", entries: [{ id: "layout-tokens", name: "Spacing & surfaces", description: "The base scale and approved component exceptions.", Page: LayoutPage }] },
  { name: "Actions", entries: [
    { id: "components-buttons", name: "Buttons", description: "Primary, secondary, neutral, destructive and disabled.", Page: lazy(() => import("./demos/button")) },
    { id: "components-chips", name: "Chips", description: "Live, neutral and warning.", Page: lazy(() => import("./demos/chip")) },
  ] },
  { name: "Forms & inputs", entries: [{ id: "components-inputs", name: "Inputs", description: "Labels, focus, errors and disabled states.", Page: lazy(() => import("./demos/input")) }] },
  { name: "Surfaces", entries: [{ id: "components-cards", name: "Cards", description: "Quiet surfaces with rounded corners and borders.", Page: lazy(() => import("./demos/card")) }] },
  { name: "Ride data", entries: [
    { id: "components-ride-cards", name: "Ride cards", description: "Title, date, teal route and three mono stats.", Page: lazy(() => import("./demos/ride-card")) },
    { id: "components-maps", name: "Route previews", description: "Recorded, live, planned and current position geometry.", Page: lazy(() => import("./demos/route-preview")) },
  ] },
  { name: "Navigation", entries: [{ id: "components-navigation", name: "Tab bar", description: "Asphalt bar, orange active tab, muted inactive.", Page: lazy(() => import("./demos/tab-bar")) }] },
  { name: "Charts", entries: [{ id: "charts-telemetry", name: "Telemetry", description: "Teal speed and elevation over a muted grid.", Page: lazy(() => import("./demos/telemetry-chart")) }] },
  { name: "Feedback", entries: [
    { id: "components-alerts", name: "Alerts", description: "Semantic icons, retry and dismiss. No colored bars.", Page: lazy(() => import("./demos/alert")) },
    { id: "components-loading", name: "Loading", description: "Garage skeletons and the orange spinner.", Page: lazy(() => import("./demos/loading")) },
    { id: "components-empty-states", name: "Empty states", description: "Muted mark, heading and one primary action.", Page: lazy(() => import("./demos/empty-state")) },
  ] },
  { name: "Content", entries: [{ id: "content-voice", name: "Rider-to-rider", description: "Short copy. Clear verbs. No pressure.", Page: ContentPage }] },
];
export const ALL_ENTRIES = [OVERVIEW_ENTRY, ...NAV_GROUPS.flatMap(group => group.entries)];
if (new Set(ALL_ENTRIES.map(entry => entry.id)).size !== ALL_ENTRIES.length) throw new Error("Duplicate preview page ID");
