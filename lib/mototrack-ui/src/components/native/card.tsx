import React from "react";
import { Pressable, StyleSheet, View, type AccessibilityRole, type AccessibilityState, type StyleProp, type ViewStyle } from "react-native";
import { tap } from "./haptics";
import { C, M, radii, space, useFocusRing } from "./theme";

type CardProps = {
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; testID?: string;
  accessibilityRole?: AccessibilityRole; accessibilityState?: AccessibilityState; accessibilityLabel?: string;
};
/** Garage surface, border 1, radius 20, no shadow. Pressable when onPress is set (light haptic, scale feedback). */
export function Card({ children, style, onPress, testID, accessibilityRole, accessibilityState, accessibilityLabel, borderColor = C.border, fill = C.garage, radius = radii.card }: CardProps & { borderColor?: string; fill?: string; radius?: number }) {
  const { focusProps, ring } = useFocusRing();
  const base: ViewStyle = { backgroundColor: fill, borderColor, borderWidth: M.border, borderRadius: radius, overflow: "hidden" };
  // Preserve a caller's resting transform without removing the native transform attribute.
  const restingTransform = StyleSheet.flatten(style)?.transform ?? [{ scale: 1 }];
  if (onPress) return (
    <Pressable testID={testID} accessibilityRole={accessibilityRole ?? "button"} accessibilityState={accessibilityState} accessibilityLabel={accessibilityLabel} {...focusProps}
      onPress={() => { tap(); onPress(); }} style={({ pressed }) => [base, { minWidth: M.touch, minHeight: M.touch }, style, { transform: pressed ? [{ scale: 0.985 }] : restingTransform }, ring]}>{children}</Pressable>
  );
  return <View testID={testID} accessibilityRole={accessibilityRole} accessibilityState={accessibilityState} accessibilityLabel={accessibilityLabel} style={[base, style]}>{children}</View>;
}
/** Legacy Panel API. glow is accepted without a glow/accent border; flat = control radius. padded = 16. */
export function Panel({ children, style, flat, onPress, padded = true, testID }: {
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean; flat?: boolean; onPress?: () => void; padded?: boolean; testID?: string;
}) {
  return <Card testID={testID} onPress={onPress} borderColor={C.border} radius={flat ? radii.control : radii.card}
    style={[padded && { padding: space["4"] }, style]}>{children}</Card>;
}
/** Legacy CutBox API. Source shape replaces cut corners: cut is ignored, flat/size choose control radius. */
export function CutBox({ children, style, fill = C.garage, stroke = C.border, flat, onPress, testID, accessibilityRole, accessibilityState }: CardProps & {
  fill?: string; stroke?: string; cut?: number; flat?: boolean; strokeWidth?: number;
}) {
  return <Card testID={testID} onPress={onPress} fill={fill} borderColor={stroke} radius={flat ? radii.control : radii.card}
    accessibilityRole={accessibilityRole} accessibilityState={accessibilityState} style={style}>{children}</Card>;
}
