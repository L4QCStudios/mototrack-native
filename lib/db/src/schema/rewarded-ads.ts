import { pgTable, text, timestamp, primaryKey, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { users } from "./redline";

// Server-issued opaque identifiers; never send an account ID or profile to the ad provider.
export const rewardedAdIntents = pgTable("rewarded_ad_intents", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  client_key: text("client_key").notNull(),
  subject: text("subject").notNull(),
  ad_unit: text("ad_unit").notNull(),
  month: text("month").notNull(),
  status: text("status", { enum: ["pending", "cancelled", "expired", "pro", "granted"] }).default("pending").notNull(),
  created_date: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [
  uniqueIndex("rewarded_ad_intents_retry").on(t.user_id, t.client_key),
  uniqueIndex("rewarded_ad_intents_subject").on(t.subject),
  index("rewarded_ad_intents_owner").on(t.user_id, t.created_date),
]);

// Retain only provider transaction deduplication after account deletion, without an owner link.
export const rewardedAdReceipts = pgTable("rewarded_ad_receipts", {
  provider: text("provider").notNull(),
  transaction_id: text("transaction_id").notNull(),
  intent_id: text("intent_id").references(() => rewardedAdIntents.id, { onDelete: "set null" }),
  payload_sha256: text("payload_sha256").notNull(),
  completed_month: text("completed_month").notNull(),
  outcome: text("outcome", { enum: ["cancelled", "expired", "pro", "granted"] }).notNull(),
  created_date: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.provider, t.transaction_id] })]);

export const insertRewardedAdIntentSchema = createInsertSchema(rewardedAdIntents);
export const insertRewardedAdReceiptSchema = createInsertSchema(rewardedAdReceipts);
export type RewardedAdIntent = typeof rewardedAdIntents.$inferSelect;
export type RewardedAdReceipt = typeof rewardedAdReceipts.$inferSelect;
