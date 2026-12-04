import { Feather } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { tap, thud } from "./haptics";
import { C, FONTS, M, T, radii, s, space, useFocusRing } from "./theme";
import { useScriptStyle } from "./localization";

/** Legacy app variants plus web names. primary=default, outline=secondary(web outline), soft/neutral=secondary, danger=destructive. */
export type ButtonVariant = "primary" | "outline" | "ghost" | "danger" | "soft" | "default" | "secondary" | "neutral" | "destructive" | "link";
export type ButtonProps = {
  label?: string; onPress?: () => void; variant?: ButtonVariant; icon?: keyof typeof Feather.glyphMap;
  disabled?: boolean; loading?: boolean; size?: "sm" | "md" | "lg" | "default" | "icon"; style?: StyleProp<ViewStyle>;
  testID?: string; full?: boolean; accessibilityLabel?: string; children?: React.ReactNode;
};
function look(v: ButtonVariant) {
  switch (v) {
    case "primary": case "default": return { bg: C.orange, border: C.orange, fg: C.asphalt, bw: 0 };
    case "outline": return { bg: "transparent", border: C.orange, fg: C.orange, bw: M.focus };
    case "soft": case "secondary": case "neutral": return { bg: C.border, border: C.border, fg: C.chalk, bw: 0 };
    case "danger": case "destructive": return { bg: C.danger, border: C.danger, fg: C.asphalt, bw: 0 };
    default: return { bg: "transparent", border: "transparent", fg: v === "link" ? C.orange : C.chalk, bw: 0 };
  }
}
/** Inter 16/600, min 48, horizontal 28, radius 12. Primary keeps the heavy haptic. Disabled = border fill/muted, no activation. */
export function Button({ label, onPress, variant = "primary", icon, disabled, loading, size = "md", style, testID, full, accessibilityLabel, children }: ButtonProps) {
  const script = useScriptStyle({ fontFamily: FONTS.bodySemi });
  const off = !!disabled || !!loading;
  const v = off ? { bg: C.border, border: C.border, fg: C.muted, bw: 0 } : look(variant);
  const iconOnly = size === "icon" || (!label && !children);
  const { focusProps, ring } = useFocusRing();
  return (
    <View style={[full && { alignSelf: "stretch" }, style]}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: off, busy: !!loading }} aria-busy={!!loading} disabled={off} {...focusProps}
        onPress={() => { if (variant === "primary" || variant === "default") thud(); else tap(); onPress?.(); }}
        style={({ pressed }) => ({
          minHeight: size === "lg" ? M.buttonHeight + space["2"] : M.buttonHeight, minWidth: M.touch,
          paddingHorizontal: iconOnly ? space["3"] : M.buttonPadX, borderRadius: radii.control,
          backgroundColor: v.bg, borderColor: v.border, borderWidth: v.bw, flexDirection: "row",
          alignItems: "center", justifyContent: "center", gap: space["2"], opacity: pressed ? 0.85 : 1,
          // Fabric processes explicit undefined as null on release; keep an identity transform.
          transform: [{ translateY: pressed ? M.border : 0 }], ...ring,
        })}>
        {loading ? <ActivityIndicator size="small" color={v.fg} /> : icon ? <Feather name={icon} size={M.icon} color={v.fg} /> : null}
        {label ? <Text style={[{ fontFamily: FONTS.bodySemi, fontSize: T.body.size, lineHeight: T.body.line, color: v.fg,
          textDecorationLine: variant === "link" ? "underline" : "none" }, script]}>{label}</Text> : null}
        {children}
      </Pressable>
    </View>
  );
}
/** 48px square icon control. active = orange (action state). */
export function IconButton({ icon, onPress, label, active, testID, color, disabled }: {
  icon: keyof typeof Feather.glyphMap; onPress: () => void; label: string; active?: boolean; testID?: string; color?: string; disabled?: boolean;
}) {
  const { focusProps, ring } = useFocusRing();
  // RN Web drops composite selected state. A button uses pressed, not the
  // aria-selected state reserved for options/tabs. Native keeps selected.
  const webSelection = Platform.OS === "web" && active !== undefined ? { "aria-pressed": active } : {};
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: !!active }}
      {...webSelection} disabled={disabled} {...focusProps} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.iconBtn, active && { borderColor: C.orange }, pressed && { opacity: 0.6 }, disabled && { opacity: 0.5 }, ring]}>
      <Feather name={icon} size={M.icon} color={color ?? (active ? C.orange : C.chalk)} />
    </Pressable>
  );
}
