import { pgTable, text, timestamp, date, doublePrecision, boolean, jsonb, uniqueIndex, integer, index, primaryKey, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

const base = () => ({
  id: text("id").primaryKey(),
  created_by_id: text("created_by_id").notNull(),
  created_date: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
  updated_date: timestamp("updated_date", { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable("redline_users", {
  id: text("id").primaryKey(), email: text("email").notNull(), full_name: text("full_name"),
  role: text("role").default("user").notNull(),
  can_publish_official_events: boolean("can_publish_official_events").default(false).notNull(),
  language: text("language").default("auto").notNull(),
  units: text("units").default("auto").notNull(),
  locale: text("locale").default("en-US").notNull(),
  // Existing accounts keep not_offered. Only identity provisioning opts new
  // app accounts in; an empty ride/garage list is never an eligibility signal.
  app_tour_status: text("app_tour_status", { enum: ["not_offered", "pending", "completed", "skipped"] }).default("not_offered").notNull(),
  subscription_status: text("subscription_status", { enum: ["free", "pro"] }).default("free").notNull(),
  subscription_source: text("subscription_source", { enum: ["stripe", "apple", "none", "revenuecat_test"] }).default("none").notNull(),
  pro_expires_at: timestamp("pro_expires_at", { withTimezone: true }),
  bonus_rides_this_month: integer("bonus_rides_this_month").default(0).notNull(),
  bonus_rides_last_reset_month: text("bonus_rides_last_reset_month").default("").notNull(),
  created_date: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
});
export const riders = pgTable("riders", {
  ...base(), display_name: text("display_name").notNull(), handle: text("handle"), bio: text("bio"),
  region: text("region"), avatar_url: text("avatar_url"), friend_code: text("friend_code").notNull(),
  experience: text("experience").default("Everyday rider"),
}, t => [uniqueIndex("riders_one_per_user").on(t.created_by_id), uniqueIndex("riders_code_unique").on(t.friend_code)]);
export const motorcycles = pgTable("motorcycles", {
  ...base(), nickname: text("nickname").notNull(), make: text("make").notNull(), model: text("model").notNull(),
  year: integer("year"), engine_cc: doublePrecision("engine_cc"), bike_type: text("bike_type"),
  photo_url: text("photo_url"), oil_change_mi: doublePrecision("oil_change_mi").default(0).notNull(),
  tire_change_mi: doublePrecision("tire_change_mi").default(0).notNull(), is_primary: boolean("is_primary").default(false).notNull(),
  notes: text("notes"),
  oil_service_cycle: text("oil_service_cycle"), tire_service_cycle: text("tire_service_cycle"),
});
export const roads = pgTable("roads", {
  ...base(), name: text("name").notNull(), region: text("region").notNull(), distance_mi: doublePrecision("distance_mi"),
  difficulty: text("difficulty"), description: text("description"), best_season: text("best_season"),
  tags: text("tags").array().default([]).notNull(), photo_url: text("photo_url"),
  trace: jsonb("trace").default([]).notNull(), added_by_name: text("added_by_name"),
  rating_sum: doublePrecision("rating_sum").default(0).notNull(), rating_count: integer("rating_count").default(0).notNull(),
});
export const rides = pgTable("rides", {
  ...base(), title: text("title").notNull(), rider_name: text("rider_name"), rider_avatar: text("rider_avatar"),
  // Public is the migration/legacy default. The API explicitly defaults new rides to crew.
  visibility: text("visibility", { enum: ["public", "crew", "private"] }).default("public").notNull(),
  // Audience-only version: timestamps can lose precision and audiences can change back.
  visibility_revision: uuid("visibility_revision").defaultRandom().notNull(),
  idempotency_key: text("idempotency_key"),
  counts_toward_limit: boolean("counts_toward_limit").default(true).notNull(),
  is_deleted: boolean("is_deleted").default(false).notNull(),
  community_review_id: text("community_review_id"),
  ride_date: date("ride_date", { mode: "string" }).notNull(), ride_type: text("ride_type"),
  distance_mi: doublePrecision("distance_mi"), duration_min: doublePrecision("duration_min"),
  avg_speed_mph: doublePrecision("avg_speed_mph"), max_speed_mph: doublePrecision("max_speed_mph"),
  motorcycle_id: text("motorcycle_id"), motorcycle_label: text("motorcycle_label"), road_id: text("road_id"),
  road_name: text("road_name"), weather: text("weather"), road_conditions: text("road_conditions"), notes: text("notes"),
  photos: text("photos").array().default([]).notNull(), trace: jsonb("trace").default([]).notNull(),
  route_points: jsonb("route_points").default([]).notNull(), start_label: text("start_label"), end_label: text("end_label"),
  simplified_route: jsonb("simplified_route").default([]).notNull(),
  social_eligible: boolean("social_eligible").default(false).notNull(),
  leaderboard_revision: integer("leaderboard_revision").default(0).notNull(),
  social_distance_mi: doublePrecision("social_distance_mi").default(0).notNull(),
  social_duration_min: doublePrecision("social_duration_min").default(0).notNull(),
  started_at: timestamp("started_at", { withTimezone: true }), ended_at: timestamp("ended_at", { withTimezone: true }),
  min_lat: doublePrecision("min_lat"), max_lat: doublePrecision("max_lat"), min_lng: doublePrecision("min_lng"), max_lng: doublePrecision("max_lng"),
  group_id: text("group_id"), event_id: text("event_id"),
}, t => [uniqueIndex("rides_recording_once").on(t.created_by_id, t.idempotency_key), index("rides_owner_month").on(t.created_by_id, t.created_date),
  index("rides_social_time").on(t.social_eligible, t.started_at, t.ended_at), index("rides_social_space").on(t.min_lat, t.max_lat, t.min_lng, t.max_lng),
  index("rides_event_tracking").on(t.event_id)]);
// A durable completion ledger is necessary to prevent retry/replay bonus grants,
// including replay of an old completion after its month's bonus reset.
export const rideRewardCompletions = pgTable("ride_reward_completions", {
  user_id: text("user_id").notNull(),
  idempotency_key: text("idempotency_key").notNull(),
  completed_month: text("completed_month").notNull(),
  created_date: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.user_id, t.idempotency_key] })]);
export const roadRatings = pgTable("road_ratings", {
  ...base(), road_id: text("road_id").notNull(), stars: integer("stars").notNull(),
  comment: text("comment"), rider_name: text("rider_name"),
});
export const friendships = pgTable("friendships", {
  ...base(), requester_id: text("requester_id").notNull(), requester_name: text("requester_name"),
  requester_avatar: text("requester_avatar"), recipient_id: text("recipient_id").notNull(),
  recipient_name: text("recipient_name"), status: text("status").default("pending").notNull(),
});
export const rideKudos = pgTable("ride_kudos", {
  ...base(), ride_id: text("ride_id").notNull(), giver_name: text("giver_name"),
}, t => [uniqueIndex("ride_kudos_once").on(t.ride_id, t.created_by_id)]);
export const rideComments = pgTable("ride_comments", {
  ...base(), ride_id: text("ride_id").notNull(), body: text("body").notNull(),
  author_name: text("author_name"), author_avatar: text("author_avatar"),
  // NULL is legacy evidence, not an approval. Audience expansion quarantines it.
  community_private: boolean("community_private"),
});
export const events = pgTable("events", {
  is_official: boolean("is_official").default(false).notNull(),
  ...base(), title: text("title").notNull(), description: text("description"),
  event_date: date("event_date", { mode: "string" }).notNull(), meet_time: text("meet_time"),
  meet_location: text("meet_location"), region: text("region"), ride_type: text("ride_type"),
  location_lat: doublePrecision("location_lat"), location_lng: doublePrecision("location_lng"),
  invite_types: text("invite_types").array().default([]).notNull(), organizer_id: text("organizer_id"),
  organizer_name: text("organizer_name"), pace: text("pace"),
  starts_at: timestamp("starts_at", { withTimezone: true }), ends_at: timestamp("ends_at", { withTimezone: true }),
  timezone: text("timezone").default("UTC").notNull(), cover_url: text("cover_url"), invite_code: text("invite_code"),
});
export const eventRsvps = pgTable("event_rsvps", {
  ...base(), event_id: text("event_id").notNull(), rider_name: text("rider_name"), rider_avatar: text("rider_avatar"),
}, t => [uniqueIndex("event_rsvps_once").on(t.event_id, t.created_by_id)]);
// Public image uploads are stored durably in Postgres, not ephemeral server files.
export const media = pgTable("redline_media", {
  id: text("id").primaryKey(), created_by_id: text("created_by_id").notNull(), mime: text("mime").notNull(),
  base64: text("base64").notNull(), created_date: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
});
export const insertRideSchema = createInsertSchema(rides).omit({ id: true, created_by_id: true, created_date: true, updated_date: true, counts_toward_limit: true, is_deleted: true, community_review_id: true });
export const insertMotorcycleSchema = createInsertSchema(motorcycles).omit({ id: true, created_by_id: true, created_date: true, updated_date: true });
export type Ride = typeof rides.$inferSelect;
export type Motorcycle = typeof motorcycles.$inferSelect;
