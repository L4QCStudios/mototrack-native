import { boolean, integer, pgTable, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { users as usersTable } from "./redline";

// Account activity is independent of ride date, quota qualification and soft deletion.
export const rideReminderAccounts = pgTable("ride_reminder_accounts", {
  ownerId: text("owner_id").primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  garageEnabled: boolean("garage_enabled").notNull().default(false),
  garageConsentKey: text("garage_consent_key").notNull().default(""),
  eventEnabled: boolean("event_enabled").notNull().default(false),
  eventConsentKey: text("event_consent_key").notNull().default(""),
  optedInAt: timestamp("opted_in_at", { withTimezone: true }),
  lastSavedAt: timestamp("last_saved_at", { withTimezone: true }),
  periodKey: text("period_key").notNull(),
  consentKey: text("consent_key").notNull(),
  lastInactivityMessage: integer("last_inactivity_message"),
  lastSummerMessage: integer("last_summer_message"),
});
export const rideReminderInstallations = pgTable("ride_reminder_installations", {
  id: text("id").primaryKey(),
  secretHash: text("secret_hash").notNull(),
  ownerId: text("owner_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  token: text("token"),
  platform: text("platform").notNull(),
  notificationChannel: text("notification_channel"),
  timezone: text("timezone"),
  locale: text("locale").default("en-US").notNull(),
  phase: text("phase").notNull().default("idle"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("ride_reminder_token_unique").on(t.token), index("ride_reminder_installation_owner").on(t.ownerId)]);
export const rideReminderCampaigns = pgTable("ride_reminder_campaigns", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  motorcycleId: text("motorcycle_id"),
  eventId: text("event_id"),
  campaignKey: text("campaign_key").notNull(),
  periodKey: text("period_key").notNull(),
  consentKey: text("consent_key").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [uniqueIndex("ride_reminder_campaign_unique").on(t.ownerId, t.campaignKey)]);
export const rideReminderDeliveries = pgTable("ride_reminder_deliveries", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id").notNull().references(() => rideReminderCampaigns.id, { onDelete: "cascade" }),
  installationId: text("installation_id").notNull(),
  token: text("token").notNull(),
  state: text("state").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  ticketId: text("ticket_id"),
  receiptChecks: integer("receipt_checks").notNull().default(0),
  errorCode: text("error_code"),
}, t => [
  uniqueIndex("ride_reminder_device_campaign_unique").on(t.campaignId, t.installationId),
  index("ride_reminder_delivery_due").on(t.state, t.nextAttemptAt),
]);
export const insertRideReminderAccountSchema = createInsertSchema(rideReminderAccounts);
export const insertRideReminderInstallationSchema = createInsertSchema(rideReminderInstallations);
export const insertRideReminderCampaignSchema = createInsertSchema(rideReminderCampaigns);
export const insertRideReminderDeliverySchema = createInsertSchema(rideReminderDeliveries);
export type RideReminderAccount = typeof rideReminderAccounts.$inferSelect;
