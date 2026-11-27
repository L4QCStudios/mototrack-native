import React from "react";
import { Text, View, type StyleProp, type TextStyle } from "react-native";
import { C, FONTS, M, T, s, space } from "./theme";

type TextProps = { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

/** Small label. Legacy name kept; source is sentence case, so no forced uppercase. */
export function Caps({ children, style, color, numberOfLines }: TextProps & { color?: string }) {
  return <Text numberOfLines={numberOfLines} style={[s.caps, color ? { color } : null, style]}>{children}</Text>;
}
/** Space Grotesk 700 heading. size defaults to H2 (22). */
export function Display({ children, style, size = T.h2.size, numberOfLines }: TextProps & { size?: number }) {
  return <Text numberOfLines={numberOfLines} accessibilityRole="header" style={[s.display, { fontSize: size, lineHeight: Math.round(size * 1.25) }, style]}>{children}</Text>;
}
export function Heading({ level = 2, children, style, numberOfLines }: TextProps & { level?: 1 | 2 | 3 }) {
  const k = level === 1 ? T.h1 : level === 2 ? T.h2 : T.h3;
  return <Text numberOfLines={numberOfLines} accessibilityRole="header" style={[s.display, { fontSize: k.size, lineHeight: k.line, fontFamily: level === 3 ? FONTS.headingMed : FONTS.heading }, style]}>{children}</Text>;
}
export function Body({ children, style, muted, numberOfLines }: TextProps & { muted?: boolean }) {
  return <Text numberOfLines={numberOfLines} style={[s.body, muted && { color: C.muted }, style]}>{children}</Text>;
}
export function Label({ children, style, numberOfLines }: TextProps) {
  return <Text numberOfLines={numberOfLines} style={[s.label, style]}>{children}</Text>;
}
export function Caption({ children, style, numberOfLines }: TextProps) {
  return <Text numberOfLines={numberOfLines} style={[s.hint, style]}>{children}</Text>;
}
/** JetBrains Mono 500 for every ride number. accent = teal (live/stat). */
export function Mono({ children, style, accent, size = T["stat-medium"] }: TextProps & { accent?: boolean; size?: number }) {
  return <Text style={[s.mono, { fontSize: size }, accent && { color: C.teal }, style]}>{children}</Text>;
}
/** Value with muted unit. Legacy label stays above for compatibility; RideStats uses units below. */
export function StatBlock({ label, value, unit, accent, size = M.rideStat }: { label: string; value: string | number; unit?: string; accent?: boolean; size?: number }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={`${label} ${value}${unit ? " " + unit : ""}`}>
      <Caps>{label}</Caps>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: space["1"], marginTop: space["1"] }}>
        <Mono accent={accent} size={size} style={{ flexShrink: 1 }}>{value}</Mono>
        {unit ? <Text style={s.unit}>{unit}</Text> : null}
      </View>
    </View>
  );
}
