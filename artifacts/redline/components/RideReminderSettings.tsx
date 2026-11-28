import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { useRideReminders } from '@/lib/reminders/provider';
import { space } from '@workspace/mototrack-ui/components/native/theme';

export function RideReminderSettings() {
  const reminders = useRideReminders();
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const openSettings = async () => {
    setSettingsError(null);
    try { await Linking.openSettings(); }
    catch { setSettingsError('Could not open notification settings. Open them from your phone settings instead.'); }
  };
  return <Panel style={{ gap: space['4'] }}>
    <Caps>Ride reminders</Caps>
    <Body muted>Opt in to receive occasional ride reminders. You can turn them off at any time.</Body>
    <Message text={reminders.error} />
    {reminders.settings ? <>
      <Button testID="ride-reminders-toggle" label={reminders.settings.enabled ? 'Turn ride reminders off' : 'Enable ride reminders'}
        variant={reminders.settings.enabled ? 'outline' : 'primary'} onPress={reminders.toggle} loading={reminders.busy} />
      <Body muted>{reminders.settings.enabled ? 'On for your account.' : 'Off for your account.'}</Body>
      {reminders.delivery === 'checking' ? <Body muted>Checking notification delivery…</Body> : null}
      {reminders.delivery === 'ready' ? <Body muted>Notifications are allowed. Your preferences follow your account.</Body> : null}
      {reminders.delivery === 'unsupported' ? <Body muted>{Platform.OS === 'web'
        ? 'Your preference is saved. Browser preview cannot receive mobile push notifications.'
        : 'Your preference is saved. Push notifications need an installed app on a physical phone, not Expo Go or a simulator.'}</Body> : null}
      {reminders.delivery === 'unconfigured' ? <Body muted>Your preference is saved. Notification delivery is not configured in this app build yet.</Body> : null}
      {reminders.delivery === 'permission' ? <Button label="Allow notifications" variant="outline"
        onPress={reminders.allowNotifications} loading={reminders.busy} testID="ride-reminders-permission" /> : null}
      {reminders.delivery === 'settings' && Platform.OS !== 'web' ? <>
        <Body muted>Your preference is saved. Allow notifications in your phone settings to receive them.</Body>
        <Button label="Open notification settings" variant="outline" onPress={openSettings} testID="ride-reminders-settings" />
      </> : null}
      {reminders.delivery === 'error' ? <>
        <Body muted>Your preference is saved. Notification delivery needs attention; recording and saving rides still work.</Body>
        <Button label="Retry notification delivery" variant="outline" onPress={reminders.refresh} loading={reminders.busy} testID="ride-reminders-retry" />
      </> : null}
    </> : <Button label={reminders.busy ? 'Loading reminder settings' : 'Load reminder settings'} variant="outline" onPress={reminders.refresh} loading={reminders.busy} />}
    {reminders.error && reminders.settings ? <Button label="Refresh reminder settings" variant="ghost" onPress={reminders.refresh} loading={reminders.busy} /> : null}
    <Message text={settingsError} />
  </Panel>;
}
