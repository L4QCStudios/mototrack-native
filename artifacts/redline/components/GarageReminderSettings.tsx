import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { useRideReminders } from '@/lib/reminders/provider';
import { space } from '@workspace/mototrack-ui/components/native/theme';

export function GarageReminderSettings() {
  const reminders = useRideReminders();
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const openSettings = async () => {
    setSettingsError(null);
    try { await Linking.openSettings(); }
    catch { setSettingsError('Could not open notification settings. Open them from your phone settings instead.'); }
  };
  return <Panel style={{ gap: space['4'] }}>
    <Caps>Service reminders</Caps>
    <Body muted>Opt in to a notification when a bike passes a MotoTrack mileage preset, based on rides recorded on this account. Separate from ride reminders; you can turn it off at any time.</Body>
    <Message text={reminders.error} />
    {reminders.settings ? <>
      <Button testID="garage-reminders-toggle" label={reminders.settings.garage_enabled ? 'Turn service reminders off' : 'Enable service reminders'}
        variant={reminders.settings.garage_enabled ? 'outline' : 'primary'} onPress={reminders.toggleGarage} loading={reminders.busy} />
      <Body muted>{reminders.settings.garage_enabled ? 'On for your account.' : 'Off for your account.'}</Body>
      {reminders.garageDelivery === 'checking' ? <Body muted>Checking notification delivery…</Body> : null}
      {reminders.garageDelivery === 'ready' ? <Body muted>Notifications are allowed. Your preferences follow your account.</Body> : null}
      {reminders.garageDelivery === 'unsupported' ? <Body muted>{Platform.OS === 'web'
        ? 'Your preference is saved. Browser preview cannot receive mobile push notifications.'
        : 'Your preference is saved. Push notifications need an installed app on a physical phone, not Expo Go or a simulator.'}</Body> : null}
      {reminders.garageDelivery === 'unconfigured' ? <Body muted>Your preference is saved. Notification delivery is not configured in this app build yet.</Body> : null}
      {reminders.garageDelivery === 'permission' ? <Button label="Allow notifications" variant="outline"
        onPress={reminders.allowNotifications} loading={reminders.busy} testID="garage-reminders-permission" /> : null}
      {reminders.garageDelivery === 'settings' && Platform.OS !== 'web' ? <>
        <Body muted>Your preference is saved. Allow notifications in your phone settings to receive them.</Body>
        <Button label="Open notification settings" variant="outline" onPress={openSettings} testID="garage-reminders-settings" />
      </> : null}
      {reminders.garageDelivery === 'error' ? <>
        <Body muted>Your preference is saved. Notification delivery needs attention; recording rides and service tracking still work.</Body>
        <Button label="Retry notification delivery" variant="outline" onPress={reminders.refresh} loading={reminders.busy} testID="garage-reminders-retry" />
      </> : null}
    </> : <Button label={reminders.busy ? 'Loading reminder settings' : 'Load reminder settings'} variant="outline" onPress={reminders.refresh} loading={reminders.busy} />}
    {reminders.error && reminders.settings ? <Button label="Refresh reminder settings" variant="ghost" onPress={reminders.refresh} loading={reminders.busy} /> : null}
    <Message text={settingsError} />
  </Panel>;
}
