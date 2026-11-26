import { pgTable, text, timestamp, doublePrecision, jsonb, primaryKey, index, integer } from "drizzle-orm/pg-core";

// Public OSM geometry is separate from owner-only travel evidence.
export const discoveryTiles = pgTable("discovery_tiles", {
  id: text("id").primaryKey(),
  segments: jsonb("segments").notNull(),
  fetched_at: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
});
export const discoveredSegments = pgTable("discovered_segments", {
  user_id: text("user_id").notNull(),
  segment_id: text("segment_id").notNull(),
  length_m: doublePrecision("length_m").notNull(),
  geometry: jsonb("geometry").notNull(),
  discovered_at: timestamp("discovered_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.user_id, t.segment_id] })]);
export const discoveryJobs = pgTable("discovery_jobs", {
  ride_id: text("ride_id").primaryKey(),
  user_id: text("user_id").notNull(),
  status: text("status").default("pending").notNull(),
  message: text("message").default("Waiting to match saved GPS to roads.").notNull(),
  completed_tiles: jsonb("completed_tiles").default([]).notNull(),
  new_meters: doublePrecision("new_meters").default(0).notNull(),
  attempts: integer("attempts").default(0).notNull(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [index("discovery_jobs_owner").on(t.user_id, t.updated_at)]);
export const discoveryBadges = pgTable("discovery_badges", {
  user_id: text("user_id").notNull(),
  badge_id: text("badge_id").notNull(),
  earned_at: timestamp("earned_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.user_id, t.badge_id] })]);
