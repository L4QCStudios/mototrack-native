import React from "react";
import { Text, View } from "react-native";
import { C, FONTS, M, radii } from "./theme";

export function initials(name?: string) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "R") + (parts[1]?.[0] ?? "")).toUpperCase();
}
/** Fallback initials avatar. Authenticated photos stay in the app: pass its MediaImage as image. */
export function Avatar({ name, size = M.avatar, image }: { name?: string; size?: number; image?: React.ReactNode }) {
  const box = { width: size, height: size, borderRadius: radii.pill, overflow: "hidden" as const };
  if (image) return <View style={box}>{image}</View>;
  return (
    <View accessibilityLabel={name} style={[box, { backgroundColor: C.border, borderWidth: M.border, borderColor: C.border, alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ fontFamily: FONTS.display, color: C.chalk, fontSize: size * 0.42 }}>{initials(name)}</Text>
    </View>
  );
}
