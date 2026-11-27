import type { RegisterRideReminderInstallationBody } from "@workspace/api-zod";

type RegisteredChannel = NonNullable<ReturnType<typeof RegisterRideReminderInstallationBody.parse>["notification_channel"]>;
export const SILENT_PUSH_CHANNEL = "mototrack-silent-v1" satisfies RegisteredChannel;
/** Legacy installs retain their channel until the updated app confirms creating the new one. */
export function silentPushOptions(device: { platform: string; notification_channel?: string | null }): { sound: null; channelId: string } {
  return { sound: null, channelId: device.platform === "android" && device.notification_channel === SILENT_PUSH_CHANNEL
    ? SILENT_PUSH_CHANNEL : "ride-reminders" };
}
