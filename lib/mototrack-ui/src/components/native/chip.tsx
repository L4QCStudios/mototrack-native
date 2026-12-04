import React from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { tick } from "./haptics";
import { Caps } from "./typography";
import { C, FONTS, M, T, radii, space, useFocusRing } from "./theme";
import { useNativeLocalization, useScriptStyle } from "./localization";

export type ChipVariant = "live" | "neutral" | "warning" | "event";
const fill = { live: [C.teal, C.asphalt], neutral: [C.border, C.chalk], warning: [C.warning, C.asphalt], event: [C.chalk, C.asphalt] } as const;
/** Pill 999, padding 8x16, label 14. Interactive chips get 48px targets via hitSlop-free min height. active = orange border (selected). */
export function Chip({ label, active, onPress, small, testID, variant = "neutral", disabled }: {
  label: string; active?: boolean; onPress?: () => void; small?: boolean; testID?: string; variant?: ChipVariant; disabled?: boolean;
}) {
  const script = useScriptStyle({ fontFamily: FONTS.bodySemi }, label);
  const [bg, fg] = disabled ? [C.border, C.muted] : fill[variant];
  const body = (
    <View style={{ backgroundColor: bg, borderRadius: radii.pill, borderWidth: M.border, borderColor: active ? C.orange : bg,
      paddingVertical: small ? space["1"] : space["2"], paddingHorizontal: small ? space["3"] : space["4"], alignSelf: "flex-start" }}>
      <Text style={[{ fontFamily: FONTS.bodySemi, fontSize: small ? T.caption.size : T.label.size, lineHeight: small ? T.caption.line : T.label.line, color: fg }, script]}>{label}</Text>
    </View>
  );
  const { focusProps, ring } = useFocusRing();
  if (!onPress) return body;
  // Toggle-button semantics on web; retain native accessibilityState.selected.
  const webSelection = Platform.OS === "web" && active !== undefined ? { "aria-pressed": active } : {};
  return (
    <Pressable testID={testID} disabled={disabled} {...focusProps} accessibilityRole="button" accessibilityState={{ selected: !!active, disabled: !!disabled }}
      {...webSelection}
      onPress={() => { tick(); onPress(); }} style={[{ minHeight: M.touch, minWidth: M.touch, justifyContent: "center", borderRadius: radii.pill }, ring]}>{body}</Pressable>
  );
}
export function ChipSelect<V extends string>({ options, value, onChange, label }: { options: readonly V[]; value: V | ""; onChange: (v: V) => void; label?: string }) {
  const { translate } = useNativeLocalization();
  return (
    <View style={{ gap: space["2"] }}>
      {label ? <Caps>{label}</Caps> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space["2"], paddingRight: space["2"] }}>
        {options.map(o => <Chip key={o} label={translate(o)} active={o === value} onPress={() => onChange(o)} />)}
      </ScrollView>
    </View>
  );
}
