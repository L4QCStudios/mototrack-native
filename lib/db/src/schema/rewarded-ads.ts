import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, primaryKey, uniqueIndex, index, integer, bigint, check } from "drizzle-orm/pg-core";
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
  callback_window_at: timestamp("callback_window_at", { withTimezone: true }),
  callback_window_count: integer("callback_window_count").default(0).notNull(),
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

// Unverified bytes are short-lived, never a receipt or evidence of an earned ride.
export const rewardedAdInbox = pgTable("rewarded_ad_inbox", {
  digest: text("digest").primaryKey(),
  intent_id: text("intent_id").notNull().references(() => rewardedAdIntents.id, { onDelete: "cascade" }),
  raw_query: text("raw_query").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  next_attempt_at: timestamp("next_attempt_at", { withTimezone: true }).defaultNow().notNull(),
  attempts: integer("attempts").default(0).notNull(),
  lease_token: text("lease_token"),
  lease_until: timestamp("lease_until", { withTimezone: true }),
}, t => [
  index("rewarded_ad_inbox_due").on(t.next_attempt_at),
  index("rewarded_ad_inbox_intent").on(t.intent_id),
  check("rewarded_ad_inbox_bytes", sql`octet_length(${t.raw_query}) BETWEEN 1 AND 8192`),
]);

// One fixed row, not an attacker-controlled key namespace or a sensitive event log.
export const rewardedAdRecoveryMetrics = pgTable("rewarded_ad_recovery_metrics", {
  id: text("id").primaryKey(),
  window_at: timestamp("window_at", { withTimezone: true }).defaultNow().notNull(),
  window_count: integer("window_count").default(0).notNull(),
  accepted: bigint("accepted", { mode: "number" }).default(0).notNull(),
  limited: bigint("limited", { mode: "number" }).default(0).notNull(),
  completed: bigint("completed", { mode: "number" }).default(0).notNull(),
  retried: bigint("retried", { mode: "number" }).default(0).notNull(),
  rejected: bigint("rejected", { mode: "number" }).default(0).notNull(),
  expired: bigint("expired", { mode: "number" }).default(0).notNull(),
  last_run_at: timestamp("last_run_at", { withTimezone: true }),
  last_success_at: timestamp("last_success_at", { withTimezone: true }),
  last_limited_at: timestamp("last_limited_at", { withTimezone: true }),
  last_retry_at: timestamp("last_retry_at", { withTimezone: true }),
}, t => [check("rewarded_ad_metrics_singleton", sql`${t.id} = 'admob'`)]);

export const insertRewardedAdInboxSchema = createInsertSchema(rewardedAdInbox);
export const insertRewardedAdRecoveryMetricsSchema = createInsertSchema(rewardedAdRecoveryMetrics);
