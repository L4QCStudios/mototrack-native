import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { reloadAppAsync } from 'expo';
import { Button, IconButton } from '@workspace/mototrack-ui/components/native/button';
import { Logo } from '@workspace/mototrack-ui/components/native/logo';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Heading } from '@workspace/mototrack-ui/components/native/typography';

export type ErrorFallbackProps = {
  error: Error;
  resetError: () => void;
};

export function ErrorFallback({ error, resetError }: ErrorFallbackProps) {
  const insets = useSafeAreaInsets();
  const [isModalVisible, setIsModalVisible] = useState(false);

  const handleRestart = async () => {
    try {
      await reloadAppAsync();
    } catch (restartError) {
      console.error('Failed to restart app:', restartError);
      resetError();
    }
  };

  const formatErrorDetails = (): string => {
    let details = `Error: ${error.message}\n\n`;
    if (error.stack) details += `Stack Trace:\n${error.stack}`;
    return details;
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.asphalt, alignItems: 'center', justifyContent: 'center', padding: space['6'] }}>
      {__DEV__ ? (
        <View style={{ position: 'absolute', top: insets.top + space['4'], right: space['4'] }}>
          <IconButton icon="alert-circle" label="View error details" onPress={() => setIsModalVisible(true)} />
        </View>
      ) : null}

      <View style={{ alignItems: 'center', gap: space['4'], width: '100%' }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Logo wordmark={false} size={M.emptyMark} label="" tone="muted" /></View>
        <Heading level={2} style={{ textAlign: 'center' }}>Something went wrong</Heading>
        <Body muted style={{ textAlign: 'center' }}>Reload the app to continue.</Body>
        <Button label="Try again" onPress={handleRestart} />
      </View>

      {__DEV__ ? (
        <Modal visible={isModalVisible} animationType="slide" transparent onRequestClose={() => setIsModalVisible(false)}>
          <View style={{ flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' }}>
            <View style={{ width: '100%', height: '90%', backgroundColor: C.garage, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, borderWidth: M.border, borderColor: C.border }}>
              <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: space['4'], paddingTop: space['4'], paddingBottom: space['3'], borderBottomWidth: M.border, borderBottomColor: C.border }]}>
                <Heading level={3}>Error details</Heading>
                <IconButton icon="x" label="Close error details" onPress={() => setIsModalVisible(false)} />
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space['4'], paddingBottom: insets.bottom + space['4'] }} showsVerticalScrollIndicator>
                <View style={{ backgroundColor: C.asphalt, borderRadius: radii.control, padding: space['4'] }}>
                  <Text style={[s.hint, s.mono]} selectable>{formatErrorDetails()}</Text>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
