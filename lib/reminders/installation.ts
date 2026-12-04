import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { clearDisplayedReminders } from './platform';
import { revokeInstallation, type OwnedReminderInstallation } from './revocation';

type Installation = OwnedReminderInstallation;
const KEY = 'redline-reminder-installation-v1';
let cached: Installation | null = null;
// Serialize installation reads/writes across provider remounts/account changes.
let serial: Promise<unknown> = Promise.resolve();
export async function persistInstallation(installation: Installation) {
  const encoded = JSON.stringify(installation);
  if (Platform.OS === 'web') await AsyncStorage.setItem(KEY, encoded);
  else await SecureStore.setItemAsync(KEY, encoded);
}
export function withInstallation<T>(fn: (installation: Installation) => Promise<T>): Promise<T> {
  const next = serial.catch(() => {}).then(async () => {
    if (!cached) {
      const stored = Platform.OS === 'web' ? await AsyncStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
      cached = stored ? JSON.parse(stored) : { installation_id: Crypto.randomUUID(),
        installation_secret: Crypto.randomUUID().replace(/-/g, '') + Crypto.randomUUID().replace(/-/g, ''), owner: null };
    }
    // Persist the revocation proof before any network side effect can succeed.
    await persistInstallation(cached!);
    try { return await fn(cached!); }
    finally { await persistInstallation(cached!); }
  });
  serial = next;
  return next;
}
export async function detachInstallation(installation: Installation) {
  await revokeInstallation(installation, clearDisplayedReminders);
}
