import { z } from "zod/v4";

export const RIDE_TYPES = [
  "Leisure", "Scenic", "Coffee / food", "Errands", "Group / social", "Charity", "Practice",
  "Commute", "Twisties", "Touring", "Track day", "Off-road", "City cruise",
] as const;
export const BIKE_TYPES = ["Sport", "Naked", "Cruiser", "Touring", "Adventure", "Dual-sport", "Classic", "Electric"] as const;
const str = z.string().max(20000);
const short = z.string().max(500);
const required = z.string().trim().min(1).max(500);
const num = z.number().finite().nonnegative().max(1e8);
const url = z.string().max(2048).refine(v => !v || /^https?:\/\//i.test(v) || /^\/api\/redline\/media\//.test(v), "Invalid image URL");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s, "Invalid date");
const trace = z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), breakBefore: z.boolean().optional() })).max(20000);
const points = z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), t: z.number().finite().nonnegative(), accuracy: z.number().finite().nonnegative().max(100000).optional(), speed: z.number().finite().min(0).max(150).optional(), heading: z.number().finite().min(0).max(360).optional(), breakBefore: z.boolean().optional() })).max(100000);
export const models = {
  Ride: {
    table: "rides", schema: z.object({
      title: required, rider_name: short.optional(), rider_avatar: url.optional(), ride_date: day,
      visibility: z.enum(["public", "crew", "private"]).optional(),
      idempotency_key: z.string().min(1).max(128).optional(),
      ride_type: z.enum(RIDE_TYPES).optional(), distance_mi: num.optional(), duration_min: num.optional(),
      avg_speed_mph: num.optional(), max_speed_mph: num.optional(), motorcycle_id: short.optional(), motorcycle_label: short.optional(),
      road_id: short.optional(), road_name: short.optional(), weather: short.optional(), road_conditions: short.optional(),
      notes: str.optional(), photos: z.array(url).max(30).optional(), trace: trace.optional(), route_points: points.optional(),
      start_label: short.optional(), end_label: short.optional(),
      group_id: short.nullable().optional(), event_id: short.nullable().optional(), upload_id: short.optional(),
    }),
  },
  Motorcycle: {
    table: "motorcycles", schema: z.object({
      nickname: required, make: required, model: required, year: z.number().int().min(1885).max(2100).optional(),
      engine_cc: num.optional(), bike_type: z.enum(BIKE_TYPES).optional(), photo_url: url.optional(),
      oil_change_mi: num.optional(), tire_change_mi: num.optional(), is_primary: z.boolean().optional(), notes: str.optional(),
    }),
  },
  Road: {
    table: "roads", schema: z.object({
      name: required, region: required, distance_mi: num.optional(), difficulty: z.enum(["Easy", "Moderate", "Challenging", "Expert"]).optional(),
      description: str.optional(), best_season: short.optional(), tags: z.array(short).max(30).optional(),
      photo_url: url.optional(), trace: trace.optional(), added_by_name: short.optional(),
      rating_sum: num.optional(), rating_count: z.number().int().nonnegative().optional(),
    }),
  },
  RoadRating: { table: "road_ratings", schema: z.object({ road_id: required, stars: z.number().int().min(1).max(5), comment: str.optional(), rider_name: short.optional() }) },
  Rider: {
    table: "riders", schema: z.object({
      display_name: z.string().max(500), handle: short.optional(), bio: str.optional(), region: short.optional(), avatar_url: url.optional(),
      friend_code: z.string().regex(/^RDL-[A-Z0-9]{4}$/), experience: z.enum(["Just starting", "Everyday rider", "Weekend warrior", "Long-haul veteran"]).optional(),
    }),
  },
  Friendship: {
    table: "friendships", schema: z.object({
      requester_id: required, requester_name: short.optional(), requester_avatar: url.optional(),
      recipient_id: required, recipient_name: short.optional(), status: z.enum(["pending", "accepted"]).optional(),
    }),
  },
  RideKudos: { table: "ride_kudos", schema: z.object({ ride_id: required, giver_name: short.optional() }) },
  RideComment: { table: "ride_comments", schema: z.object({ ride_id: required, body: z.string().trim().min(1).max(10000), author_name: short.optional(), author_avatar: url.optional() }) },
  Event: {
    table: "events", schema: z.object({
      is_official: z.boolean().optional(),
      title: required, description: str.optional(), event_date: day, meet_time: short.optional(), meet_location: short.optional(),
      region: short.optional(), ride_type: z.enum(RIDE_TYPES).optional(), invite_types: z.array(z.enum(BIKE_TYPES)).optional(),
      location_lat: z.number().finite().min(-90).max(90).nullable().optional(),
      location_lng: z.number().finite().min(-180).max(180).nullable().optional(),
      organizer_id: short.optional(), organizer_name: short.optional(), pace: z.enum(["Relaxed", "Steady", "Spirited"]).optional(),
      starts_at: z.iso.datetime().nullable().optional(), ends_at: z.iso.datetime().nullable().optional(),
      cover_url: url.nullable().optional(), timezone: short.optional(),
    }),
  },
  EventRsvp: { table: "event_rsvps", schema: z.object({ event_id: required, rider_name: short.optional(), rider_avatar: url.optional() }) },
} as const;
export type Entity = keyof typeof models;
export type Row = Record<string, any>;
export const entities = Object.keys(models) as Entity[];
export function getModel(value: string) {
  if (!Object.hasOwn(models, value)) throw Object.assign(new Error("Entity not found"), { status: 404 });
  return models[value as Entity];
}
export function haversine(a: Row, b: Row) {
  const rad = Math.PI / 180, dlat = (b.lat - a.lat) * rad, dlng = (b.lng - a.lng) * rad;
  return 7917.6 * Math.asin(Math.min(1, Math.sqrt(Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dlng / 2) ** 2)));
}
