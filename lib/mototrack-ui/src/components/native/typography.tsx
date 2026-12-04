import React from "react";
import { Text, View, type StyleProp, type TextStyle } from "react-native";
import { C, FONTS, M, T, s, space } from "./theme";
import { useScriptStyle } from "./localization";

type TextProps = { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

/** Small label. Legacy name kept; source is sentence case, so no forced uppercase. */
export function Caps({ children, style, color, numberOfLines }: TextProps & { color?: string }) {
  const script = useScriptStyle(s.caps, children);
  return <Text numberOfLines={numberOfLines} style={[s.caps, color ? { color } : null, style, script]}>{children}</Text>;
}
/** Space Grotesk 700 heading. size defaults to H2 (22). */
export function Display({ children, style, size = T.h2.size, numberOfLines }: TextProps & { size?: number }) {
  const script = useScriptStyle(s.display, children);
  return <Text numberOfLines={numberOfLines} accessibilityRole="header" style={[s.display, { fontSize: size, lineHeight: Math.round(size * 1.25) }, style, script]}>{children}</Text>;
}
export function Heading({ level = 2, children, style, numberOfLines }: TextProps & { level?: 1 | 2 | 3 }) {
  const k = level === 1 ? T.h1 : level === 2 ? T.h2 : T.h3;
  const script = useScriptStyle({ fontFamily: level === 3 ? FONTS.headingMed : FONTS.heading }, children);
  return <Text numberOfLines={numberOfLines} accessibilityRole="header" style={[s.display, { fontSize: k.size, lineHeight: k.line, fontFamily: level === 3 ? FONTS.headingMed : FONTS.heading }, style, script]}>{children}</Text>;
}
export function Body({ children, style, muted, numberOfLines }: TextProps & { muted?: boolean }) {
  const script = useScriptStyle(s.body, children);
  return <Text numberOfLines={numberOfLines} style={[s.body, muted && { color: C.muted }, style, script]}>{children}</Text>;
}
export function Label({ children, style, numberOfLines }: TextProps) {
  const script = useScriptStyle(s.label, children);
  return <Text numberOfLines={numberOfLines} style={[s.label, style, script]}>{children}</Text>;
}
export function Caption({ children, style, numberOfLines }: TextProps) {
  const script = useScriptStyle(s.hint, children);
  return <Text numberOfLines={numberOfLines} style={[s.hint, style, script]}>{children}</Text>;
}
/** JetBrains Mono 500 for every ride number. accent = teal (live/stat). */
export function Mono({ children, style, accent, size = T["stat-medium"] }: TextProps & { accent?: boolean; size?: number }) {
  const script = useScriptStyle(s.mono, children);
  return <Text style={[s.mono, { fontSize: size }, accent && { color: C.teal }, style, script]}>{children}</Text>;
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
