import { pgTable, text, timestamp, boolean, date, doublePrecision, integer, primaryKey, index, uniqueIndex, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { rides, users } from "./redline";

const instant = (name: string) => timestamp(name, { withTimezone: true });
const owner = () => text("owner_id").primaryKey().references(() => users.id, { onDelete: "cascade" });
export const privacySettings = pgTable("privacy_settings", {
  owner_id: owner(), group_tagging: boolean("group_tagging").default(true).notNull(),
  passed_discovery: boolean("passed_discovery").default(false).notNull(), onboarding_done: boolean("onboarding_done").default(false).notNull(),
  birth_date: date("birth_date", { mode: "string" }), updated_at: instant("updated_at").defaultNow().notNull(),
});
export const privacyZones = pgTable("privacy_zones", {
  id: text("id").primaryKey(), owner_id: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(), lat: doublePrecision("lat").notNull(), lng: doublePrecision("lng").notNull(), radius_m: integer("radius_m").notNull(),
}, t => [index("privacy_zones_owner").on(t.owner_id)]);
export const riderBlocks = pgTable("rider_blocks", {
  owner_id: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  target_id: text("target_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, t => [primaryKey({ columns: [t.owner_id, t.target_id] }), index("rider_blocks_reverse").on(t.target_id, t.owner_id)]);
export const riderReports = pgTable("rider_reports", {
  id: text("id").primaryKey(), owner_id: text("owner_id").references(() => users.id, { onDelete: "set null" }),
  target_id: text("target_id").notNull().references(() => users.id, { onDelete: "cascade" }), reason: text("reason").notNull(),
  created_at: instant("created_at").defaultNow().notNull(), status: text("status").default("open").notNull(),
  review_version: integer("review_version").default(0).notNull(),
});
export const ridePoints = pgTable("ride_points", {
  ride_id: text("ride_id").notNull().references(() => rides.id, { onDelete: "cascade" }), n: integer("n").notNull(),
  ts: doublePrecision("ts").notNull(), lat: doublePrecision("lat").notNull(), lng: doublePrecision("lng").notNull(),
  accuracy: doublePrecision("accuracy"), speed: doublePrecision("speed"), heading: doublePrecision("heading"), break_before: boolean("break_before").default(false).notNull(),
}, t => [primaryKey({ columns: [t.ride_id, t.n] }), index("ride_points_time").on(t.ride_id, t.ts), index("ride_points_space").on(t.lat, t.lng)]);
export const rideGroups = pgTable("ride_groups", {
  id: text("id").primaryKey(), host_id: text("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(), source: text("source").notNull(), pair_key: text("pair_key"),
  invite_code: text("invite_code"), status: text("status").default("forming").notNull(),
  created_at: instant("created_at").defaultNow().notNull(), expires_at: instant("expires_at").notNull(),
}, t => [uniqueIndex("ride_groups_pair").on(t.pair_key), uniqueIndex("ride_groups_invite").on(t.invite_code)]);
export const rideGroupMembers = pgTable("ride_group_members", {
  group_id: text("group_id").notNull().references(() => rideGroups.id, { onDelete: "cascade" }),
  user_id: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ride_id: text("ride_id").references(() => rides.id, { onDelete: "cascade" }), status: text("status").notNull(),
}, t => [primaryKey({ columns: [t.group_id, t.user_id] }), index("ride_group_members_user").on(t.user_id), index("ride_group_members_ride").on(t.ride_id)]);
export const rideEncounters = pgTable("ride_encounters", {
  ride_a: text("ride_a").notNull().references(() => rides.id, { onDelete: "cascade" }),
  ride_b: text("ride_b").notNull().references(() => rides.id, { onDelete: "cascade" }),
  occurred_at: instant("occurred_at").notNull(), coarse_place: text("coarse_place").notNull(),
  created_at: instant("created_at").defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.ride_a, t.ride_b] }), index("ride_encounters_latest").on(t.occurred_at)]);
export const riderFollows = pgTable("rider_follows", {
  owner_id: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  target_id: text("target_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, t => [primaryKey({ columns: [t.owner_id, t.target_id] })]);
export const socialNotifications = pgTable("social_notifications", {
  id: text("id").primaryKey(), owner_id: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  actor_id: text("actor_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), message: text("message").notNull(), target_id: text("target_id"),
  dedupe_key: text("dedupe_key").notNull(), created_at: instant("created_at").defaultNow().notNull(), read: boolean("read").default(false).notNull(),
  push_state: text("push_state").default("pending").notNull(),
}, t => [uniqueIndex("social_notifications_once").on(t.dedupe_key), index("social_notifications_owner").on(t.owner_id, t.created_at)]);
export const socialJobs = pgTable("ride_social_jobs", {
  ride_id: text("ride_id").primaryKey().references(() => rides.id, { onDelete: "cascade" }),
  cursor: text("cursor").default("").notNull(), due_at: instant("due_at").defaultNow().notNull(),
  locked_until: instant("locked_until"), attempts: integer("attempts").default(0).notNull(),
  generation: integer("generation").default(0).notNull(),
}, t => [index("ride_social_jobs_due").on(t.due_at, t.locked_until)]);
// A minimal tombstone prevents still-valid sessions from recreating deleted data.
export const deletedAccounts = pgTable("deleted_accounts", {
  user_hash: text("user_hash").primaryKey(), pending_auth_id: text("pending_auth_id"),
  created_at: instant("created_at").defaultNow().notNull(),
});
export const socialRateLimits = pgTable("social_rate_limits", {
  owner_id: text("owner_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  window_at: instant("window_at").defaultNow().notNull(), attempts: integer("attempts").default(0).notNull(),
});
export const rideUploads = pgTable("ride_uploads", {
  id: text("id").primaryKey(), owner_id: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  recording_key: text("recording_key").notNull(), point_count: integer("point_count").notNull(),
  ended_at: instant("ended_at").notNull(), created_at: instant("created_at").defaultNow().notNull(),
}, t => [uniqueIndex("ride_uploads_recording").on(t.owner_id, t.recording_key)]);
export const rideUploadPoints = pgTable("ride_upload_points", {
  upload_id: text("upload_id").notNull().references(() => rideUploads.id, { onDelete: "cascade" }),
  n: integer("n").notNull(), body: jsonb("body").notNull(),
}, t => [primaryKey({ columns: [t.upload_id, t.n] })]);
export const insertPrivacyZoneSchema = createInsertSchema(privacyZones);
export type PrivacyZoneRecord = typeof privacyZones.$inferSelect;
export type RidePointRecord = typeof ridePoints.$inferSelect;
