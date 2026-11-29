import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { Caption, Label } from "./typography";
import { C, FONTS, M, T, s, space } from "./theme";
import { useNativeLocalization, useScriptStyle } from "./localization";

export type TelemetryPoint = { x: number; y: number };
/** Teal series, low-opacity muted grid, mono axes with units. Renders supplied values only. */
export function TelemetryChart({ data, title, xUnit, yUnit, variant = "line", gridLines = 4, height = M.chartHeight,
  formatX = v => String(Math.round(v)), formatY = v => String(Math.round(v)), zeroBased, emptyLabel = "No telemetry for this ride" }: {
  data: TelemetryPoint[]; title: string; xUnit: string; yUnit: string; variant?: "line" | "area"; gridLines?: number; height?: number;
  formatX?: (v: number) => string; formatY?: (v: number) => string; zeroBased?: boolean; emptyLabel?: string;
}) {
  const { measurement, translate } = useNativeLocalization();
  const displayUnit = measurement?.(0, yUnit)?.unit ?? yUnit;
  data = measurement ? data.map(point => ({ ...point, y: measurement(point.y, yUnit).value })) : data;
  yUnit = displayUnit;
  title = translate(title); emptyLabel = translate(emptyLabel);
  const [w, setW] = useState(0);
  const pts = data.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 2) return <View style={{ gap: space["2"] }}><Label>{title}</Label><Caption>{emptyLabel}</Caption></View>;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = zeroBased ? Math.min(0, ...ys) : Math.min(...ys), maxY = Math.max(...ys);
  const sx = (v: number) => ((v - minX) / (maxX - minX || 1)) * w;
  const sy = (v: number) => height - ((v - minY) / (maxY - minY || 1)) * (height - M.routeWidth) - M.routeWidth / 2;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x)} ${sy(p.y)}`).join(" ");
  const ticks = Array.from({ length: gridLines + 1 }, (_, i) => i / gridLines);
  const axis = { fontFamily: FONTS.mono, fontSize: T["stat-unit-small"], color: C.muted };
  return (
    <View style={{ gap: space["2"], direction: "ltr" }} accessible accessibilityRole="image"
      accessibilityLabel={translate("{title}: {minY} to {maxY} {yUnit} over {minX} to {maxX} {xUnit}", {
        title, minY: formatY(Math.min(...ys)), maxY: formatY(maxY), yUnit, minX: formatX(minX), maxX: formatX(maxX), xUnit,
      })}>
      <Label>{title} <Text style={s.hint}>({yUnit})</Text></Label>
      <View style={{ flexDirection: "row", gap: space["2"] }}>
        <View style={{ height, justifyContent: "space-between" }}>{[...ticks].reverse().map(t => <Text key={t} style={axis}>{formatY(minY + (maxY - minY) * t)}</Text>)}</View>
        <View style={{ flex: 1 }} onLayout={e => setW(e.nativeEvent.layout.width)}>
          {w > 0 && <Svg width={w} height={height}>
            {ticks.map(t => <Line key={t} x1={0} x2={w} y1={t * height} y2={t * height} stroke={C.muted} strokeOpacity={M.gridOpacity} strokeWidth={M.border} />)}
            {variant === "area" && <Path d={`${line} L${w} ${height} L0 ${height} Z`} fill={C.teal} fillOpacity={M.gridOpacity} />}
            <Path d={line} fill="none" stroke={C.teal} strokeWidth={M.routeWidth} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>}
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: space["1"] }}>
            <Text style={axis}>{formatX(minX)} {xUnit}</Text><Text style={axis}>{formatX(maxX)} {xUnit}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
/** Speed dial: teal arc for live speed, muted track, danger zone above redline, mono readout. Legacy props kept; unit defaults to mph. */
export function TelemetryDial({ speed, live, size = 230, max = 120, redline = 100, unit = "mph" }: { speed: number; live?: boolean; size?: number; max?: number; redline?: number; unit?: string }) {
  const { measurement, translate, language } = useNativeLocalization();
  const scriptStyle = useScriptStyle({ fontFamily: FONTS.bodySemi });
  const formatter = useMemo(() => new Intl.NumberFormat(language, { maximumFractionDigits: 0 }), [language]);
  if (measurement) {
    const presentation = measurement(speed, unit);
    max = measurement(max, unit).value;
    redline = measurement(redline, unit).value;
    speed = presentation.value;
    unit = presentation.unit;
  }
  const start = 135, sweep = 270, cx = size / 2, cy = size / 2, r = size / 2 - 18;
  const pol = (deg: number, rr: number) => { const a = (deg * Math.PI) / 180; return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) }; };
  const arc = (from: number, to: number, rr: number) => { const a = pol(from, rr), b = pol(to, rr); return `M${a.x},${a.y} A${rr},${rr} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x},${b.y}`; };
  const v = Math.max(0, Math.min(max, Number.isFinite(speed) ? speed : 0));
  const ang = start + (v / max) * sweep, rl = start + (redline / max) * sweep;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={translate("Speed {value} {unit}{live}", {
      value: formatter.format(v), unit, live: live ? ", " + translate("Live") : "",
    })} style={{ width: size, height: size * 0.86, alignItems: "center" }}>
      <Svg width={size} height={size}>
        <Path d={arc(start, start + sweep, r)} stroke={C.border} strokeWidth={10} strokeLinecap="round" fill="none" />
        <Path d={arc(rl, start + sweep, r)} stroke={C.danger} strokeWidth={10} fill="none" />
        {v > 0.3 && <Path d={arc(start, ang, r)} stroke={C.teal} strokeWidth={10} strokeLinecap="round" fill="none" />}
        {Array.from({ length: 13 }).map((_, i) => {
          const d = start + (i / 12) * sweep; const a = pol(d, r - 12), b = pol(d, r - (i % 2 === 0 ? 24 : 18)); const lp = pol(d, r - 36);
          return <React.Fragment key={i}>
            <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={C.muted} strokeOpacity={i % 2 ? 0.5 : 1} strokeWidth={M.iconStroke} strokeLinecap="round" />
            {i % 2 === 0 && <SvgText x={lp.x} y={lp.y + 4} fontSize={T["stat-unit-small"]} fill={C.muted} fontFamily={FONTS.mono} textAnchor="middle">{formatter.format((i / 12) * max)}</SvgText>}
          </React.Fragment>;
        })}
        <Circle cx={cx} cy={cy} r={5} fill={C.teal} />
      </Svg>
      <View style={{ position: "absolute", top: size * 0.5, alignItems: "center" }}>
        <Text style={[s.mono, { fontSize: T["stat-large"], lineHeight: T["stat-large"] + 4, minWidth: T["stat-large"] * 2, textAlign: "center" }]}>{formatter.format(v)}</Text>
        <Text style={[s.unit, { textTransform: "none" }]}>{unit}</Text>
      </View>
      {live ? <View style={{ position: "absolute", top: space["1"], right: space["1"], flexDirection: "row", alignItems: "center", gap: space["1"],
        backgroundColor: C.teal, borderRadius: 999, paddingHorizontal: space["3"], paddingVertical: space["1"] }}>
        <Text style={[{ fontFamily: FONTS.bodySemi, fontSize: T.caption.size, color: C.asphalt }, scriptStyle]}>{translate("Live")}</Text></View> : null}
    </View>
  );
}
