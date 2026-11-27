import React from 'react';
import { Linking, Platform } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { useRideReminders } from '@/lib/reminders/provider';
import { space } from '@workspace/mototrack-ui/components/native/theme';

export function RideReminderSettings() {
  const reminders = useRideReminders();
  return <Panel style={{ gap: space['4'] }}>
    <Caps>Ride reminders</Caps>
    <Body muted>A friendly nudge after 10½ days without a saved ride. One ride on any device resets your account's timer.</Body>
    <Body muted>Quiet in December, January and February. A fresh summer welcome on June 1. Calendar dates use UTC for everyone.</Body>
    <Message text={reminders.error} />
    {reminders.settings ? <>
      <Button testID="ride-reminders-toggle" label={reminders.settings.enabled ? 'Turn ride reminders off' : 'Enable ride reminders'}
        variant={reminders.settings.enabled ? 'outline' : 'primary'} onPress={reminders.toggle} loading={reminders.busy} />
      <Body muted>{reminders.settings.enabled ? 'Enabled for your account.' : 'Off for your account.'} {reminders.settings.registered_devices} push-enabled device(s) connected.</Body>
      {Platform.OS === 'web' ? <Body muted>Browser preview can change your account setting, but cannot receive native push notifications. Connect each phone from an installed native build.</Body> : <>
        <Button label={reminders.deviceConnected ? 'Reconnect this phone' : 'Connect this phone'} variant="outline"
          onPress={reminders.connect} loading={reminders.busy} testID="ride-reminders-connect" />
        <Button label="Open notification settings" variant="ghost" onPress={() => { void Linking.openSettings().catch(() => {}); }} />
      </>}
      <Body muted>Recording and paused rides suppress reminders once synced. Offline changes and notifications already delivered cannot always be recalled.</Body>
    </> : <Button label="Load reminder settings" variant="outline" onPress={reminders.refresh} loading={reminders.busy} />}
  </Panel>;
}
