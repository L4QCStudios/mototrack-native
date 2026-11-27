import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { tick } from "./haptics";
import { Logo } from "./logo";
import { Body, Heading } from "./typography";
import { C, M, s, space } from "./theme";

/** Section heading with optional text action (orange = action). */
export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space["2"] }}>
    <Text accessibilityRole="header" style={s.label}>{title}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={() => { tick(); onAction?.(); }} style={{ minHeight: M.touch, justifyContent: "center" }}>
      <Text style={[s.label, { color: C.orange }]}>{action}</Text></Pressable> : null}
  </View>;
}
/** Page heading. Sentence case: the title is rendered as written. */
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: React.ReactNode }) {
  return <View style={{ gap: space["2"], marginBottom: space["4"] }}>
    {eyebrow ? <Text style={[s.caps, { color: C.teal }]}>{eyebrow}</Text> : null}
    <Heading level={1}>{title}</Heading>
    {description ? <Body muted>{description}</Body> : null}
    {actions ? <View style={{ flexDirection: "row", gap: space["3"], marginTop: space["2"], flexWrap: "wrap" }}>{actions}</View> : null}
  </View>;
}
/** Visual screen header. The app supplies topInset and navigation callbacks (router stays in the app). */
export function TopBar({ topInset = 0, onBack, backLabel = "Back", onBrandPress, brand, right }: {
  topInset?: number; onBack?: () => void; backLabel?: string; onBrandPress?: () => void; brand?: boolean; right?: React.ReactNode;
}) {
  return <View style={[s.top, { paddingTop: topInset + space["2"] }]}>
    {onBack ? <Pressable testID="back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={() => { tick(); onBack(); }}
      style={{ flexDirection: "row", alignItems: "center", gap: space["1"], minHeight: M.touch }}>
      <Feather name="chevron-left" size={M.icon} color={C.orange} /><Text style={s.label}>{backLabel}</Text></Pressable>
      : brand ? <Pressable accessibilityRole="button" accessibilityLabel="MotoTrack home" disabled={!onBrandPress} onPress={onBrandPress} style={{ minHeight: M.touch, justifyContent: "center" }}>
        <Logo size={30} /></Pressable> : <View />}
    <View style={{ flexDirection: "row", gap: space["2"] }}>{right}</View>
  </View>;
}
/** Rating stars (warning). */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return <View accessible accessibilityLabel={`${Math.round(value)} of 5`} style={{ flexDirection: "row", gap: 2 }}>
    {[1, 2, 3, 4, 5].map(i => <Feather key={i} name="star" size={size} color={i <= Math.round(value) ? C.warning : C.border} />)}
  </View>;
}
