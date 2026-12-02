import { pgTable, text, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { users } from "./redline";
import { riderReports } from "./ride-social";

const instant = (name: string) => timestamp(name, { withTimezone: true });
// Membership is provisioned by the publisher, never through a rider-facing API.
export const communityReviewers = pgTable("community_reviewers", {
  user_id: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  granted_at: instant("granted_at").defaultNow().notNull(),
});
export const communityRestrictions = pgTable("community_restrictions", {
  user_id: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  active: boolean("active").default(true).notNull(),
  updated_at: instant("updated_at").defaultNow().notNull(),
});
export const communityContentReviews = pgTable("community_content_reviews", {
  id: text("id").primaryKey(),
  owner_id: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  entity: text("entity").notNull(),
  target_id: text("target_id"),
  fingerprint: text("fingerprint").notNull(),
  summary: text("summary").notNull(),
  photo_ids: text("photo_ids").array().notNull().default([]),
  state: text("state").notNull().default("checking"),
  reason: text("reason").notNull().default("screening"),
  version: text("version").notNull().default("mototrack-community-1"),
  created_at: instant("created_at").defaultNow().notNull(),
  updated_at: instant("updated_at").defaultNow().notNull(),
}, t => [uniqueIndex("community_content_once").on(t.owner_id, t.entity, t.fingerprint)]);
export const communityModerationAudit = pgTable("community_moderation_audit", {
  id: text("id").primaryKey(),
  reviewer_id: text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
  target_id: text("target_id").references(() => users.id, { onDelete: "set null" }),
  report_id: text("report_id").references(() => riderReports.id, { onDelete: "set null" }),
  content_review_id: text("content_review_id").references(() => communityContentReviews.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  request_key: text("request_key").notNull(),
  fingerprint: text("fingerprint").notNull(),
  created_at: instant("created_at").defaultNow().notNull(),
}, t => [uniqueIndex("community_moderation_once").on(t.reviewer_id, t.request_key)]);
export const insertCommunityReviewer = createInsertSchema(communityReviewers);
export const insertCommunityRestriction = createInsertSchema(communityRestrictions);
export const insertCommunityModerationAudit = createInsertSchema(communityModerationAudit);
export const insertCommunityContentReview = createInsertSchema(communityContentReviews);
export type CommunityReviewer = typeof communityReviewers.$inferSelect;
export type CommunityRestriction = typeof communityRestrictions.$inferSelect;
export type CommunityModerationAudit = typeof communityModerationAudit.$inferSelect;
