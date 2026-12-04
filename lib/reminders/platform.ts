import type { NotificationAccess } from './notification-policy';
export const nativePushAvailable = false;
export const notificationChannel = null;
export async function notificationAccess(): Promise<NotificationAccess> { return 'unsupported'; }
export async function pushToken(_requestPermission: boolean): Promise<string | null> { return null; }
export function listenForReminder(_owner: () => string | null, _show: (kind?: string) => boolean, _tap: (data: Record<string, unknown>) => void, _rotated: () => void) {
  return () => {};
}
export async function clearDisplayedReminders() {}
