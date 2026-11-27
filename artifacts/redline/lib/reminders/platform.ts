export const nativePushAvailable = false;
export const notificationChannel = null;
export async function pushToken(_requestPermission: boolean): Promise<string | null> { return null; }
export function listenForReminder(_owner: () => string | null, _show: () => boolean, _tap: (data: Record<string, unknown>) => void, _rotated: () => void) {
  return () => {};
}
export async function clearDisplayedReminders() {}
