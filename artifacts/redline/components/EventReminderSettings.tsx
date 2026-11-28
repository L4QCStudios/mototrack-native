import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { space } from '@workspace/mototrack-ui/components/native/theme';
import { useRideReminders } from '@/lib/reminders/provider';

export function EventReminderSettings() {
  const reminders = useRideReminders();
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const enabled = !!reminders.settings?.event_enabled;
  const openSettings = async () => {
    setSettingsError(null);
    try { await Linking.openSettings(); }
    catch { setSettingsError('Could not open notification settings. Open them from your phone settings instead.'); }
  };
  return <Panel style={{ gap: space['4'] }}>
    <Caps>Event reminders</Caps>
    <Body muted>Opt in to a reminder at 7 PM in your phone’s current time zone the night before events you’re going to. Works year-round, separately from ride and service reminders. Your choice follows your account.</Body>
    <Body muted>Each phone refreshes its time zone when you open or reconnect the app. After travelling, open MotoTrack so reminders can follow your new local time.</Body>
    <Message text={reminders.error} />
    {reminders.settings ? <>
      <Button testID="event-reminders-toggle" label={enabled ? 'Turn event reminders off' : 'Enable event reminders'}
        variant={enabled ? 'outline' : 'primary'} onPress={reminders.toggleEvents} loading={reminders.busy} />
      <Body muted>{enabled ? 'On for your account.' : 'Off for your account.'}</Body>
      {reminders.eventDelivery === 'checking' ? <Body muted>Checking notification delivery…</Body> : null}
      {reminders.eventDelivery === 'ready' ? <Body muted>Notifications are allowed. Tapping a reminder opens the event.</Body> : null}
      {reminders.eventDelivery === 'unsupported' ? <Body muted>{Platform.OS === 'web'
        ? 'Your preference is saved. Browser preview cannot receive mobile push notifications.'
        : 'Your preference is saved. Push notifications need an installed app on a physical phone, not Expo Go or a simulator.'}</Body> : null}
      {reminders.eventDelivery === 'unconfigured' ? <Body muted>Your preference is saved. Notification delivery is not configured in this app build yet.</Body> : null}
      {reminders.eventDelivery === 'permission' ? <Button label="Allow notifications" variant="outline"
        onPress={reminders.allowNotifications} loading={reminders.busy} testID="event-reminders-permission" /> : null}
      {reminders.eventDelivery === 'settings' && Platform.OS !== 'web' ? <>
        <Body muted>Your preference is saved. Allow notifications in your phone settings to receive them.</Body>
        <Button label="Open notification settings" variant="outline" onPress={openSettings} testID="event-reminders-settings" />
      </> : null}
      {reminders.eventDelivery === 'error' ? <>
        <Body muted>Your preference is saved. Notification delivery needs attention; events and RSVPs still work.</Body>
        <Button label="Retry notification delivery" variant="outline" onPress={reminders.refresh} loading={reminders.busy} testID="event-reminders-retry" />
      </> : null}
    </> : <Button label={reminders.busy ? 'Loading reminder settings' : 'Load reminder settings'} variant="outline"
      onPress={reminders.refresh} loading={reminders.busy} />}
    {reminders.error && reminders.settings ? <Button label="Refresh reminder settings" variant="ghost" onPress={reminders.refresh} loading={reminders.busy} /> : null}
    <Message text={settingsError} />
  </Panel>;
}
