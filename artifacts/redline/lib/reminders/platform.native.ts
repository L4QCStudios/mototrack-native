import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const nativePushAvailable = Device.isDevice && Constants.executionEnvironment !== 'storeClient';
export async function pushToken(requestPermission: boolean) {
  if (!nativePushAvailable) {
    if (requestPermission) throw new Error('Push reminders need an installed native build on a physical phone, not Expo Go or a simulator.');
    return null;
  }
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('ride-reminders', {
    name: 'Ride reminders', importance: Notifications.AndroidImportance.DEFAULT,
  });
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && requestPermission && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
    if (requestPermission) throw new Error('Notifications are not allowed. You can allow them in your phone settings, then connect this phone again.');
    return null;
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    if (requestPermission) throw new Error('This native build still needs its Expo project ID and push credentials configured. Your account setting has not been changed.');
    return null;
  }
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}
export function listenForReminder(owner: () => string | null, show: () => boolean, tap: (data: Record<string, unknown>) => void, rotated: () => void) {
  Notifications.setNotificationHandler({
    handleNotification: async notification => {
      const data = notification.request.content.data;
      const allowed = data?.owner_id === owner() && (data.kind === 'ride-reminder' ? show() : data.kind === 'group' || data.kind === 'follow');
      return { shouldShowBanner: allowed, shouldShowList: allowed, shouldPlaySound: allowed, shouldSetBadge: false };
    },
  });
  const handle = (response: Notifications.NotificationResponse | null) => {
    const data = response?.notification.request.content.data;
    if (data && ['ride-reminder', 'group', 'follow'].includes(String(data.kind))) {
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
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(shown.filter(n => n.request.content.data?.kind === 'ride-reminder')
    .map(n => Notifications.dismissNotificationAsync(n.request.identifier)));
}
