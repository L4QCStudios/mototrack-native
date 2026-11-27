import type { RideReminderInstallationInput } from '@workspace/api-client-react';

// Version the ID: Android cannot silence an already-created audible channel.
export const SILENT_PUSH_CHANNEL = 'mototrack-silent-v1' satisfies NonNullable<RideReminderInstallationInput['notification_channel']>;
export function silentPresentation(allowed: boolean) {
  return { shouldShowBanner: allowed, shouldShowList: allowed, shouldPlaySound: false, shouldSetBadge: false };
}
