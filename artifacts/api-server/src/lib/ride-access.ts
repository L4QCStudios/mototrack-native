import type { Entity } from "./redline-models";

export type Viewer = { id: string; role?: string } | null;
export type Bind = (value: unknown) => string;

/** The alias is a trusted table/alias constant, never request input. */
export function rideAccessSql(viewer: Viewer, bind: Bind, alias = "rides"): string {
  // to_jsonb also handles the soft-delete flag introduced by the allowance system.
  const live = `COALESCE(to_jsonb(${alias})->>'is_deleted','false') <> 'true'`;
  if (!viewer) return `(${live} AND ${alias}.visibility='public')`;
  const id = bind(viewer.id);
  return `(${live} AND (
    ${alias}.created_by_id=${id} OR ${alias}.visibility='public' OR
    (${alias}.visibility='crew' AND EXISTS (
      SELECT 1 FROM friendships audience
      WHERE audience.status='accepted' AND (
        (audience.requester_id=${id} AND audience.recipient_id=${alias}.created_by_id) OR
        (audience.recipient_id=${id} AND audience.requester_id=${alias}.created_by_id)
      )
    ))
  ))`;
}

/** One policy is shared by bootstrap, list, detail, count, aggregate and linked responses. */
export function entityAccessSql(entity: Entity, viewer: Viewer, bind: Bind): string | null {
  if (entity === "Ride") return rideAccessSql(viewer, bind);
  if (entity === "RideComment" || entity === "RideKudos") {
    const table = entity === "RideComment" ? "ride_comments" : "ride_kudos";
    return `EXISTS (SELECT 1 FROM rides visible_ride WHERE visible_ride.id=${table}.ride_id AND ${rideAccessSql(viewer, bind, "visible_ride")})`;
  }
  if (entity === "Friendship") {
    if (!viewer) return "FALSE";
    if (viewer.role === "admin") return null;
    const id = bind(viewer.id);
    return `(created_by_id=${id} OR recipient_id=${id})`;
  }
  return null;
}

/** Recognize internal photos regardless of relative/absolute representation or URL query. */
export function internalMediaId(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value, "https://redline.invalid");
    const match = url.pathname.match(/^\/api\/redline\/media\/([a-f0-9-]{36})$/i);
    return match?.[1]?.toLowerCase() ?? null;
  } catch { return null; }
}

/** Matches old absolute links too, without trusting their hostname or accepting substrings. */
export function mediaReferenceSql(column: string, id: string): string {
  return `split_part(split_part(${column},'?',1),'#',1) ~ ('(^|^https?://[^/]+)' || '/api/redline/media/' || ${id} || '$')`;
}

export function mediaAccessSql(viewer: Viewer, bind: Bind): string {
  const owner = viewer ? `m.created_by_id=${bind(viewer.id)} OR ` : "";
  const linked = (alias: string) => `EXISTS (SELECT 1 FROM unnest(${alias}.photos) photo WHERE ${mediaReferenceSql("photo", "m.id")})`;
  const rideAccess = rideAccessSql(viewer, bind, "photo_ride");
  // A photo shared across audiences inherits the most restrictive linked ride.
  // Otherwise a public profile/road could accidentally bypass a private ride's audience.
  return `(${owner}(
    NOT EXISTS (SELECT 1 FROM rides photo_ride WHERE ${linked("photo_ride")} AND NOT ${rideAccess})
    AND (
      EXISTS (SELECT 1 FROM rides linked_ride WHERE ${linked("linked_ride")})
      OR EXISTS (SELECT 1 FROM riders WHERE ${mediaReferenceSql("riders.avatar_url", "m.id")})
      OR EXISTS (SELECT 1 FROM motorcycles WHERE ${mediaReferenceSql("motorcycles.photo_url", "m.id")})
      OR EXISTS (SELECT 1 FROM roads WHERE ${mediaReferenceSql("roads.photo_url", "m.id")})
    )
  ))`;
}
