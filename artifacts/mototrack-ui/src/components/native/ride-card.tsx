import React from "react";
import { Text, View } from "react-native";
import { Card } from "./card";
import { RoutePreview, type TracePoint } from "./route-preview";
import { C, FONTS, M, T, s, space } from "./theme";

export type RideStat = { label: string; value: string | number; unit?: string };
/** Title 20 Space Grotesk + caption date. */
export function RideTitle({ title, date }: { title: string; date?: string }) {
  return <View style={{ gap: space["1"] }}>
    <Text accessibilityRole="header" numberOfLines={2} style={{ fontFamily: FONTS.headingMed, fontSize: T.h3.size, lineHeight: T.h3.line, color: C.chalk }}>{title}</Text>
    {date ? <Text style={s.hint}>{date}</Text> : null}
  </View>;
}
/** Three mono 26 stats: first teal, others chalk, muted uppercase unit/label below. */
export function RideStats({ stats, size = M.rideStat }: { stats: RideStat[]; size?: number }) {
  return <View style={{ flexDirection: "row", gap: space["3"] }}>
    {stats.slice(0, 3).map((st, i) => (
      <View key={st.label} style={{ flex: 1, minWidth: 0, gap: space["1"] }} accessible accessibilityLabel={`${st.label} ${st.value}${st.unit ? " " + st.unit : ""}`}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[s.mono, { fontSize: size, color: i === 0 ? C.teal : C.chalk }]}>{st.value}</Text>
        <Text numberOfLines={1} style={s.unit}>{st.unit ? `${st.unit} · ${st.label}` : st.label}</Text>
      </View>
    ))}
  </View>;
}
/** Teal route with chalk end dot, sized for cards. Preserves breakBefore GPS gaps. */
export function RideRoute({ points }: { points?: TracePoint[] | null }) {
  if (!points || points.length < 2) return null;
  return <RoutePreview points={points} height={M.rideRoute} markers="card" grid={false} accessibilityLabel="Ride route" />;
}
/** Card frame for app-owned ride compositions (media, visibility, cheers stay in the app). */
export function RideCardFrame({ children, onPress, testID, accessibilityLabel }: { children: React.ReactNode; onPress?: () => void; testID?: string; accessibilityLabel?: string }) {
  return <Card testID={testID} onPress={onPress} accessibilityLabel={accessibilityLabel} style={{ padding: space["4"], gap: space["4"] }}>{children}</Card>;
}
/** Convenience composition matching the web RideCard. */
export function RideCard({ title, date, route, stats, onOpen, testID, children }: {
  title: string; date?: string; route?: TracePoint[] | null; stats: RideStat[]; onOpen?: () => void; testID?: string; children?: React.ReactNode;
}) {
  return <RideCardFrame testID={testID} onPress={onOpen} accessibilityLabel={onOpen ? `Open ride ${title}${date ? ", " + date : ""}` : undefined}>
    <RideTitle title={title} date={date} /><RideRoute points={route} /><RideStats stats={stats} />{children}
  </RideCardFrame>;
}
