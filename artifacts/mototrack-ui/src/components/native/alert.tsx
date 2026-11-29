import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { Button } from "./button";
import { tick } from "./haptics";
import { C, M, radii, s, space } from "./theme";
import { useNativeLocalization, useScriptStyle } from "./localization";

export type AlertVariant = "info" | "success" | "warning" | "danger";
const meta = {
  info: { icon: "info", color: C.teal }, success: { icon: "check-circle", color: C.success },
  warning: { icon: "alert-triangle", color: C.warning }, danger: { icon: "alert-circle", color: C.danger },
} as const;
/** Garage/border 1, semantic icon, no colored bar. danger/warning announce assertively. */
export function Alert({ variant = "info", title, children, actionLabel, onAction, actionLoading, onDismiss, testID }: {
  variant?: AlertVariant; title: string; children?: React.ReactNode; actionLabel?: string; onAction?: () => void;
  actionLoading?: boolean; onDismiss?: () => void; testID?: string;
}) {
  const { translate } = useNativeLocalization();
  const script = useScriptStyle(s.label);
  const m = meta[variant];
  const urgent = variant === "danger" || variant === "warning";
  return (
    <View testID={testID} accessibilityRole={urgent ? "alert" : "summary"} accessibilityLiveRegion={urgent ? "assertive" : "polite"}
      style={{ flexDirection: "row", gap: space["3"], padding: space["4"], backgroundColor: C.garage, borderWidth: M.border, borderColor: C.border, borderRadius: radii.card }}>
      <Feather name={m.icon} size={M.icon} color={m.color} />
      <View style={{ flex: 1, gap: space["1"] }}>
        <Text style={[s.label, script]}>{translate(title)}</Text>
        {typeof children === "string" ? <Text style={[s.hint, script]}>{translate(children)}</Text> : children}
        {actionLabel && onAction ? <View style={{ marginTop: space["2"], alignSelf: "flex-start" }}><Button variant="neutral" label={actionLabel} onPress={onAction} loading={actionLoading} /></View> : null}
      </View>
      {onDismiss ? <Pressable accessibilityRole="button" accessibilityLabel={`Dismiss: ${title}`} onPress={() => { tick(); onDismiss(); }}
        style={{ width: M.touch, height: M.touch, margin: -space["3"], alignItems: "center", justifyContent: "center" }}>
        <Feather name="x" size={M.icon} color={C.muted} /></Pressable> : null}
    </View>
  );
}
/** Legacy inline Message API (text, tone) rendered as a compact Alert. ok = success. */
export function Message({ text, tone = "error" }: { text?: string | null; tone?: "error" | "ok" | "warn" }) {
  if (!text) return null;
  return <Alert variant={tone === "ok" ? "success" : tone === "warn" ? "warning" : "danger"} title={text} />;
}
