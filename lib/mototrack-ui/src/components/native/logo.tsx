import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { metrics } from "../../lib/native-theme";
import { C, FONTS, T } from "./theme";

const mark = metrics.logo;
const MIN = parseFloat(mark["min-size"]);
/** Exact supplied M-route mark. tone="muted" is for empty states only. */
export function Logo({ size = mark["default-size"], wordmark = true, label = "MotoTrack", tone = "brand" }: {
  size?: number; wordmark?: boolean; label?: string; tone?: "brand" | "muted";
}) {
  const sz = Math.max(size, MIN);
  const stroke = tone === "muted" ? C.muted : C.orange;
  const dot = tone === "muted" ? C.muted : C.chalk;
  return (
    <View accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label || undefined}
      style={{ flexDirection: "row", alignItems: "center", gap: sz * mark["gap-ratio"] }}>
      <Svg width={sz} height={sz} viewBox={mark.viewbox}>
        <Polyline points={mark.points} fill="none" stroke={stroke} strokeWidth={mark.stroke} strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={mark["dot-x"]} cy={mark["dot-y"]} r={mark["dot-radius"]} fill={dot} />
      </Svg>
      {wordmark ? (
        <Text style={{ fontFamily: FONTS.display, fontSize: sz * mark["wordmark-ratio"], letterSpacing: T.display.tracking, color: C.chalk }}>
          MOTO<Text style={{ color: C.orange }}>TRACK</Text>
        </Text>
      ) : null}
    </View>
  );
}
