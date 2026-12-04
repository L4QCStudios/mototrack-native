export type Base = { id: string; created_by_id: string; created_date: string; updated_date?: string };
export type Pt = { x: number; y: number; breakBefore?: boolean };
export type RoutePoint = { lat: number; lng: number; breakBefore?: boolean };
export type GeoPt = RoutePoint & { t: number; accuracy?: number; speed?: number; heading?: number };
export const RIDE_TYPES = [
  'Leisure', 'Scenic', 'Coffee / food', 'Errands', 'Group / social', 'Charity', 'Practice',
  'Commute', 'Twisties', 'Touring', 'Track day', 'Off-road', 'City cruise',
] as const;
export const DEFAULT_RIDE_TYPE = 'Leisure' as const;
export const BIKE_TYPES = ['Sport', 'Naked', 'Cruiser', 'Touring', 'Adventure', 'Dual-sport', 'Classic', 'Electric'] as const;
export const DIFFICULTIES = ['Easy', 'Moderate', 'Challenging', 'Expert'] as const;
export const EXPERIENCES = ['Just starting', 'Everyday rider', 'Weekend warrior', 'Long-haul veteran'] as const;
export const PACES = ['Relaxed', 'Steady', 'Spirited'] as const;

export type Ride = Base & {
  community_review_id?: string | null;
  title: string; rider_name?: string; rider_avatar?: string; ride_date: string; ride_type?: string;
  distance_mi?: number; duration_min?: number; avg_speed_mph?: number; max_speed_mph?: number;
  motorcycle_id?: string; motorcycle_label?: string; road_id?: string; road_name?: string;
  weather?: string; road_conditions?: string; notes?: string; photos?: string[];
  trace?: Pt[]; route_points?: GeoPt[]; visibility?: Visibility; visibility_revision?: string; idempotency_key?: string; counts_toward_limit?: boolean; is_deleted?: boolean;
  simplified_route?: RoutePoint[]; group_id?: string | null; event_id?: string | null;
  started_at?: string | null; ended_at?: string | null; social_eligible?: boolean;
};
export type Visibility = 'public' | 'crew' | 'private';
export const VISIBILITY: { key: Visibility; label: string; icon: 'globe' | 'users' | 'lock'; desc: string }[] = [
  { key: 'public', label: 'Public', icon: 'globe', desc: 'Any rider can see it in All riders, including your trace and photos.' },
  { key: 'crew', label: 'Crew', icon: 'users', desc: 'Only accepted crew members and you. Pending requests do not count.' },
  { key: 'private', label: 'Private', icon: 'lock', desc: 'Only you. Hidden from feeds, counts and crossings.' },
];
export type Motorcycle = Base & {
  locked?: boolean;
  nickname: string; make?: string; model?: string; year?: number; engine_cc?: number; bike_type?: string;
  photo_url?: string; oil_change_mi?: number; tire_change_mi?: number; is_primary?: boolean; notes?: string;
};
export type Road = Base & {
  name: string; region: string; distance_mi?: number; difficulty?: string; description?: string;
  best_season?: string; tags?: string[]; photo_url?: string; trace?: Pt[]; added_by_name?: string;
  rating_sum?: number; rating_count?: number;
};
export type RoadRating = Base & { road_id: string; stars: number; comment?: string; rider_name?: string };
export type Rider = Base & {
  display_name: string; handle?: string; bio?: string; region?: string; avatar_url?: string;
  friend_code: string; experience?: string;
};
export type Friendship = Base & {
  requester_id: string; requester_name?: string; requester_avatar?: string; recipient_id: string;
  recipient_name?: string; status: 'pending' | 'accepted';
};
export type RideKudos = Base & { ride_id: string; giver_name?: string };
export type RideComment = Base & { ride_id: string; body: string; author_name?: string; author_avatar?: string };
export type RedEvent = Base & {
  title: string; description?: string; event_date: string; meet_time?: string; meet_location?: string;
  region?: string; ride_type?: string; invite_types?: string[]; organizer_id?: string; organizer_name?: string; pace?: string;
  starts_at?: string | null; ends_at?: string | null; cover_url?: string | null; invite_code?: string | null; timezone?: string;
  location_lat?: number | null; location_lng?: number | null; distance_km?: number; my_rsvp_id?: string | null; going_count?: number;
  /** Server-owned. Official events are publicly attributed to MotoTrack; the real owner stays private. */
  is_official?: boolean; can_manage?: boolean;
};
/** Public publisher id the server stamps on every official event. */
export const OFFICIAL_ORGANIZER_ID = 'mototrack-official' as const;
/** Brand verification comes from server flags, never from a display name. */
export const isOfficialEvent = (e: Pick<RedEvent, 'is_official' | 'organizer_id'> | null | undefined) =>
  e?.is_official === true && e.organizer_id === OFFICIAL_ORGANIZER_ID;
export type EventRsvp = Base & { event_id: string; rider_name?: string; rider_avatar?: string };
export type User = { id: string; email?: string; full_name?: string; can_publish_official_events?: boolean };
