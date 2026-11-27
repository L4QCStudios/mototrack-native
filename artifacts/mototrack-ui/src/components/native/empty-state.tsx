import { Feather } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { Button } from "./button";
import { Panel } from "./card";
import { Logo } from "./logo";
import { Body, Heading } from "./typography";
import { M, space } from "./theme";

/** Muted Logo mark, H2 and one primary action. The legacy icon prop is accepted for compatibility but the source requires the mark. */
export function EmptyState({ title, description, action, actionLabel, onAction, actionLoading }: {
  icon?: keyof typeof Feather.glyphMap; title: string; description?: string; action?: React.ReactNode;
  actionLabel?: string; onAction?: () => void; actionLoading?: boolean;
}) {
  return (
    <Panel style={{ alignItems: "center", paddingVertical: space["8"], gap: space["3"] }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Logo wordmark={false} size={M.emptyMark} label="" tone="muted" />
      </View>
      <Heading level={2} style={{ textAlign: "center" }}>{title}</Heading>
      {description ? <Body muted style={{ textAlign: "center", maxWidth: 300 }}>{description}</Body> : null}
      {action ? <View style={{ marginTop: space["2"] }}>{action}</View>
        : actionLabel && onAction ? <View style={{ marginTop: space["2"] }}><Button label={actionLabel} onPress={onAction} loading={actionLoading} /></View> : null}
    </Panel>
  );
}
