import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { C, M, radii, s, space } from "./theme";
import { useNativeLocalization, useScriptStyle } from "./localization";

const native = Platform.OS !== "web";
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (live) setReduced(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduced;
}
/** Garage/border skeleton. Legacy h prop kept. Static under reduced motion. */
export function Skeleton({ h = 80, style, shape = "card" }: { h?: number; style?: StyleProp<ViewStyle>; shape?: "line" | "card" }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.5, duration: 700, useNativeDriver: native }),
      Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: native }),
    ]));
    a.start(); return () => a.stop();
  }, [v, reduced]);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ height: shape === "line" ? M.skeletonLine : h, backgroundColor: C.garage, borderWidth: M.border, borderColor: C.border,
      borderRadius: shape === "line" ? radii.control : radii.card, opacity: v }, style]} />;
}
/** Orange-stroke spinner with an announced label. */
export function Spinner({ label = "Loading", showLabel = false, size = M.spinner }: { label?: string; showLabel?: boolean; size?: number }) {
  const { translate } = useNativeLocalization();
  const scriptStyle = useScriptStyle(s.hint);
  label = translate(label);
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: native }));
    a.start(); return () => a.stop();
  }, [v, reduced]);
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: space["3"] }}>
      <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
        <Svg width={size} height={size} viewBox="0 0 24 24"><Circle cx={12} cy={12} r={10} fill="none" stroke={C.orange} strokeWidth={M.iconStroke} strokeLinecap="round" strokeDasharray={[44, 20]} /></Svg>
      </Animated.View>
      {showLabel ? <Text style={[s.hint, scriptStyle, { flexShrink: 1 }]}>{label}</Text> : null}
    </View>
  );
}
/** Chalk dot with teal pulse: current position / live state. Static under reduced motion. */
export function PulseDot({ size = 10 }: { size?: number }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(0.4); return; }
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1600, useNativeDriver: native }));
    a.start(); return () => a.stop();
  }, [v, reduced]);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: C.teal,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 3] }) }] }} />
      <View style={{ width: size * 0.7, height: size * 0.7, borderRadius: size, backgroundColor: C.chalk }} />
    </View>
  );
}

/** Labelled skeleton stack for list/detail loading. */
export function LoadingBlock({ label }: { label: string }) {
  const { translate } = useNativeLocalization();
  const scriptStyle = useScriptStyle(s.caps);
  label = translate(label);
  return (
    <View style={{ gap: space["3"] }} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
      <Text style={[s.caps, scriptStyle]}>{label}</Text>
      <Skeleton h={M.rideRoute + space["8"] + space["3"]} />
      <Skeleton h={M.rideRoute} />
      <Skeleton h={M.rideRoute} />
    </View>
  );
}
