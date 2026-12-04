import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import * as Device from 'expo-device';
import type { NotificationResponse } from 'expo-notifications';
import { Platform } from 'react-native';
import { SILENT_PUSH_CHANNEL, silentPresentation, type NotificationAccess } from './notification-policy';

// Use the same native Expo Go detector as the notification SDK. The legacy
// executionEnvironment value is not a reliable capability check.
export const nativePushAvailable = Device.isDevice && !isRunningInExpoGo();
function notificationSDK(): typeof import('expo-notifications') {
  // Metro includes the module, but must not evaluate its registration side
  // effects in Expo Go. Every caller checks nativePushAvailable first.
  return require('expo-notifications');
}
export const notificationChannel = Platform.OS === 'android' ? SILENT_PUSH_CHANNEL : null;
export async function notificationAccess(): Promise<NotificationAccess> {
  if (!nativePushAvailable) return 'unsupported';
  const Notifications = notificationSDK();
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL)
    return permission.canAskAgain ? 'permission' : 'settings';
  return Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId ? 'ready' : 'unconfigured';
}
export async function pushToken(requestPermission: boolean) {
  if (!nativePushAvailable) {
    if (requestPermission) throw new Error('Push reminders need an installed native build on a physical phone, not Expo Go or a simulator.');
    return null;
  }
  const Notifications = notificationSDK();
  if (Platform.OS === 'android') {
    const channel = await Notifications.setNotificationChannelAsync(SILENT_PUSH_CHANNEL, {
      name: 'MotoTrack notifications', importance: Notifications.AndroidImportance.DEFAULT,
      sound: null, enableVibrate: false, showBadge: false,
    });
    if (!channel) throw new Error('Could not prepare silent MotoTrack notifications. Please retry.');
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && requestPermission && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: false },
  });
  if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
    if (requestPermission) throw new Error('Notifications are not allowed. You can allow them in your phone settings.');
    return null;
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    if (requestPermission) throw new Error('This native build still needs its Expo project ID and push credentials configured. Your account preference is separate from notification delivery.');
    return null;
  }
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}
export function listenForReminder(owner: () => string | null, show: (kind?: string) => boolean, tap: (data: Record<string, unknown>) => void, rotated: () => void) {
  // Expo Go Android throws when subscribing to remote push-token events.
  // Availability must guard listeners too, not only permission/token requests.
  if (!nativePushAvailable) return () => {};
  const Notifications = notificationSDK();
  Notifications.setNotificationHandler({
    handleNotification: async notification => {
      const data = notification.request.content.data;
      const activeOwner = owner();
      const allowed = !!activeOwner && data?.owner_id === activeOwner && (data.kind === 'ride-reminder' || data.kind === 'garage-service' || data.kind === 'event-reminder'
        ? show(String(data.kind)) : data.kind === 'group' || data.kind === 'follow' || data.kind === 'ride_cheer' || data.kind === 'ride_comment');
      return silentPresentation(allowed);
    },
  });
  const handle = (response: NotificationResponse | null) => {
    const data = response?.notification.request.content.data;
    if (data && ['ride-reminder', 'garage-service', 'event-reminder', 'group', 'follow', 'ride_cheer', 'ride_comment'].includes(String(data.kind))) {
      tap(data);
      void Notifications.clearLastNotificationResponseAsync();
    }
  };
  const listener = Notifications.addNotificationResponseReceivedListener(handle);
  void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
  // Re-fetch the Expo token; this event itself carries an APNs/FCM token, not an Expo token.
  const rotation = Notifications.addPushTokenListener(rotated);
  return () => { listener.remove(); rotation.remove(); };
}
export async function clearDisplayedReminders() {
  if (!nativePushAvailable) return;
  const Notifications = notificationSDK();
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(shown.filter(n => ['ride-reminder', 'garage-service', 'event-reminder'].includes(String(n.request.content.data?.kind)))
    .map(n => Notifications.dismissNotificationAsync(n.request.identifier)));
}
