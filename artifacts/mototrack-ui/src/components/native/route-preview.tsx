import React, { useState } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import { PulseDot } from "./loading";
import { Caption } from "./typography";
import { C, M, radii } from "./theme";

/** Normalized 0..1 point; breakBefore starts a new GPS segment (signal gap). */
export type TracePoint = { x: number; y: number; breakBefore?: boolean };
export function segmentsOf(points: TracePoint[]): TracePoint[][] {
  const out: TracePoint[][] = [];
  for (const p of points) { if (!out.length || p.breakBefore) out.push([]); out[out.length - 1].push(p); }
  return out.filter(seg => seg.length >= 2);
}
export type RoutePreviewProps = {
  points?: TracePoint[] | null; planned?: TracePoint[] | null; height?: number; live?: boolean;
  /** Current position marker; defaults to last point when live. */
  current?: TracePoint | null; markers?: "map" | "card" | "none"; grid?: boolean;
  emptyLabel?: string; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
};
/** SVG route surface: teal 4 round recorded/live, orange dashed planned, success start, chalk finish, chalk current with teal pulse. No tiles. */
export function RoutePreview({ points, planned, height = M.mapHeight, live, current, markers = "map", grid = true, emptyLabel, accessibilityLabel, style }: RoutePreviewProps) {
  const [w, setW] = useState(0);
  const pad = 14;
  const pts = (points ?? []).filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const plan = (planned ?? []).filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const X = (p: TracePoint) => pad + p.x * (w - pad * 2);
  const Y = (p: TracePoint) => pad + p.y * (height - pad * 2);
  const xy = (seg: TracePoint[]) => seg.map(p => `${X(p)},${Y(p)}`).join(" ");
  const first = pts[0], last = pts[pts.length - 1];
  const cur = current ?? (live ? last : undefined);
  const r = M.routeDot / 2;
  const empty = pts.length < 2 && plan.length < 2;
  return (
    <View accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? (empty ? (emptyLabel ?? (live ? "Waiting for GPS" : "No route")) : live ? "Live route" : "Recorded route")}
      onLayout={e => setW(e.nativeEvent.layout.width)}
      style={[{ height, backgroundColor: C.asphalt, borderWidth: M.border, borderColor: C.border, borderRadius: markers === "card" ? radii.control : radii.card, overflow: "hidden" }, style]}>
      {w > 0 && !empty && (
        <Svg width={w} height={height}>
          {grid && Array.from({ length: Math.ceil(w / 32) }).map((_, i) => <Line key={"x" + i} x1={i * 32} y1={0} x2={i * 32} y2={height} stroke={C.muted} strokeOpacity={M.gridOpacity / 2} strokeWidth={M.border} />)}
          {grid && Array.from({ length: Math.ceil(height / 32) }).map((_, i) => <Line key={"y" + i} x1={0} y1={i * 32} x2={w} y2={i * 32} stroke={C.muted} strokeOpacity={M.gridOpacity / 2} strokeWidth={M.border} />)}
          {plan.length >= 2 && <Polyline points={xy(plan)} fill="none" stroke={C.orange} strokeWidth={M.routeWidth} strokeDasharray={[M.dash, M.dash]} strokeLinecap="round" strokeLinejoin="round" />}
          {segmentsOf(pts).map((seg, i) => <Polyline key={i} points={xy(seg)} fill="none" stroke={C.teal} strokeWidth={M.routeWidth} strokeLinecap="round" strokeLinejoin="round" />)}
          {first && last && pts.length >= 2 && markers === "map" && <>
            <Circle cx={X(first)} cy={Y(first)} r={r} fill={C.success} />
            {!live && <Circle cx={X(last)} cy={Y(last)} r={r} fill={C.chalk} />}
          </>}
          {last && pts.length >= 2 && markers === "card" && <Circle cx={X(last)} cy={Y(last)} r={r} fill={C.chalk} />}
        </Svg>
      )}
      {w > 0 && !empty && cur ? <View pointerEvents="none" style={{ position: "absolute", left: X(cur) - M.routeDot / 2, top: Y(cur) - M.routeDot / 2 }}><PulseDot size={M.routeDot} /></View> : null}
      {empty ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Caption>{emptyLabel ?? (live ? "Waiting for GPS" : "No route recorded")}</Caption></View> : null}
    </View>
  );
}
/** Legacy NeonTrace API (points, height, live) on the source route style. */
export function NeonTrace({ points, height = 140, live }: { points?: TracePoint[] | null; height?: number; live?: boolean }) {
  return <RoutePreview points={points} height={height} live={live} />;
}
