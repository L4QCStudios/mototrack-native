import { useState } from "react";
import { StyleSheet } from "react-native";
import { FONTS, metrics, px, radii, space } from "../../lib/native-theme";

const b = metrics.brand;
/** Brand roles for native components. Orange acts, teal is live/GPS/recorded. */
export const C = {
  asphalt: b.asphalt, garage: b.garage, border: b.border, chalk: b.chalk, muted: b.muted,
  orange: b.orange, orangeDark: b["orange-dark"], teal: b.teal, warning: b.warning, danger: b.danger, success: b.success,
  /** Modal backdrop: asphalt at 82% opacity. */
  scrim: b.asphalt + "D1",
} as const;
const c = metrics.component;
/** Numeric component metrics converted once from tokens. */
export const M = {
  touch: px(c["touch-min"]), buttonHeight: px(c.button.height), buttonPadX: px(c.button["padding-x"]),
  border: px(c.border), focus: px(c["focus-width"]), icon: px(c["icon-size"]), iconStroke: c["icon-stroke"],
  routeWidth: px(c["route-width"]), routeDot: px(c["route-dot"]), rideStat: px(c["ride-stat-size"]),
  rideRoute: px(c["ride-route-height"]), mapHeight: px(c["map-height"]), chartHeight: px(c["chart-height"]),
  gridOpacity: c["grid-opacity"], dash: px(c.dash), spinner: px(c["spinner-size"]), skeletonLine: px(c["skeleton-line"]),
  emptyMark: px(c["empty-mark"]), tabBar: px(c["tab-bar-height"]),
  avatar: px(c.avatar), avatarSmall: px(c["avatar-small"]), avatarLarge: px(c["avatar-large"]),
} as const;
const t = metrics.type;
export const T = t;
export { FONTS, radii, space };

/** Shared text and layout styles; replaces the app's legacy `s` export. */
export const s = StyleSheet.create({
  caps: { fontFamily: FONTS.bodySemi, fontSize: t.caption.size, lineHeight: t.caption.line, color: C.muted },
  display: { fontFamily: FONTS.display, color: C.chalk },
  body: { fontFamily: FONTS.body, fontSize: t.body.size, lineHeight: t.body.line, color: C.chalk },
  label: { fontFamily: FONTS.bodySemi, fontSize: t.label.size, lineHeight: t.label.line, color: C.chalk },
  mono: { fontFamily: FONTS.mono, color: C.chalk, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: FONTS.mono, fontSize: t["stat-unit-small"], color: C.muted, textTransform: "uppercase" },
  hint: { fontFamily: FONTS.body, fontSize: t.caption.size, lineHeight: t.caption.line, color: C.muted },
  error: { fontFamily: FONTS.bodySemi, fontSize: t.caption.size, lineHeight: t.caption.line, color: C.danger },
  input: { borderWidth: M.border, borderColor: C.border, backgroundColor: C.garage, color: C.chalk, fontFamily: FONTS.body,
    fontSize: t.body.size, lineHeight: t.body.line, paddingHorizontal: space["4"], minHeight: M.touch, borderRadius: radii.control },
  iconBtn: { width: M.touch, height: M.touch, borderWidth: M.border, borderColor: C.border, alignItems: "center",
    justifyContent: "center", backgroundColor: C.garage, borderRadius: radii.control },
  row: { flexDirection: "row", alignItems: "center", gap: space["3"] },
  screen: { flex: 1, backgroundColor: C.asphalt },
  content: { paddingHorizontal: space["4"], paddingTop: space["2"], paddingBottom: space["8"], gap: space["4"] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space["4"], paddingBottom: space["3"] },
});

/** Keyboard focus ring for Pressables: teal 2 with offset 2 (source §2). */
export function useFocusRing() {
  const [focused, setFocused] = useState(false);
  return {
    focusProps: { onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
    ring: focused ? { outlineColor: C.teal, outlineWidth: M.focus, outlineStyle: "solid" as const, outlineOffset: M.focus } : null,
  };
}
