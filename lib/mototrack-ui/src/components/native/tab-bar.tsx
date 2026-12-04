import { Feather } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { C, FONTS, M, T, radii } from "./theme";

/** Visual-only tab bar theme for expo-router Tabs. Routes, hrefs and native-tabs logic stay in the app. */
export const tabBarColors = { active: C.orange, inactive: C.muted, background: C.asphalt, border: C.border } as const;
export const tabBarScreenOptions = {
  tabBarActiveTintColor: C.orange,
  tabBarInactiveTintColor: C.muted,
  tabBarLabelStyle: { fontFamily: FONTS.bodySemi, fontSize: T.caption.size },
  tabBarItemStyle: { minHeight: M.touch },
  tabBarStyle: { backgroundColor: C.asphalt, borderTopWidth: M.border, borderTopColor: C.border, elevation: 0 },
} as const;
/** Feather icon with the orange top indicator when focused. */
export function TabBarIcon({ name, color, focused }: { name: keyof typeof Feather.glyphMap; color: string; focused: boolean }) {
  return <View style={{ alignItems: "center" }}>
    {focused ? <View style={{ position: "absolute", top: -8, width: 24, height: M.focus, borderRadius: radii.pill, backgroundColor: C.orange }} /> : null}
    <Feather name={name} size={M.icon} color={color} />
  </View>;
}
/** Record action tab: orange rounded control (replaces the rotated diamond). */
export function RecordTabIcon({ focused, icon = "radio" }: { focused: boolean; icon?: keyof typeof Feather.glyphMap }) {
  return <View style={{ width: M.touch, height: M.touch, marginTop: -14, borderRadius: radii.control, backgroundColor: C.orange,
    alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: C.asphalt, opacity: focused ? 1 : 0.92 }}>
    <Feather name={icon} size={M.icon} color={C.asphalt} />
  </View>;
}
