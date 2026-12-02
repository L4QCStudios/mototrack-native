import type { Entity } from "./redline-models";
import { unlockedBikeSql } from "./garage-access";
import { communityVisibleSql } from "./community-policy";

export type Viewer = { id: string; role?: string } | null;
export type Bind = (value: unknown) => string;
const adultProfileSql = (owner: string) => `EXISTS(SELECT 1 FROM privacy_settings age WHERE age.owner_id=${owner} AND age.birth_date<=CURRENT_DATE-interval '18 years')`;
const liveRideSql = (alias: string) => `COALESCE(to_jsonb(${alias})->>'is_deleted','false') <> 'true'`;
export function notBlockedSql(viewer: Viewer, bind: Bind, ownerColumn: string): string {
  if (!viewer) return communityVisibleSql(ownerColumn, null);
  const id = bind(viewer.id);
  return `(${communityVisibleSql(ownerColumn, id)} AND NOT EXISTS(SELECT 1 FROM rider_blocks b WHERE
    (b.owner_id=${id} AND b.target_id=${ownerColumn}) OR (b.target_id=${id} AND b.owner_id=${ownerColumn})))`;
}
export function profileAccessSql(viewer: Viewer, bind: Bind, ownerColumn: string): string {
  const grown = adultProfileSql(ownerColumn);
  if (!viewer) return `(${grown} AND ${communityVisibleSql(ownerColumn, null)})`;
  const id = bind(viewer.id);
  return `(${notBlockedSql(viewer, bind, ownerColumn)} AND (${ownerColumn}=${id} OR ${grown} OR EXISTS(
    SELECT 1 FROM friendships f WHERE f.status='accepted' AND
      ((f.requester_id=${id} AND f.recipient_id=${ownerColumn}) OR (f.recipient_id=${id} AND f.requester_id=${ownerColumn})))
      OR EXISTS(SELECT 1 FROM ride_group_members mine JOIN ride_group_members theirs ON mine.group_id=theirs.group_id
        JOIN ride_groups shared ON shared.id=mine.group_id WHERE shared.source='invite' AND shared.status='confirmed'
        AND mine.user_id=${id} AND theirs.user_id=${ownerColumn} AND mine.status='confirmed' AND theirs.status='confirmed')))`;
}

/** The alias is a trusted table/alias constant, never request input. */
export function rideAccessSql(viewer: Viewer, bind: Bind, alias = "rides"): string {
  // to_jsonb also handles the soft-delete flag introduced by the allowance system.
  const live = liveRideSql(alias);
  const people = profileAccessSql(viewer, bind, `${alias}.created_by_id`);
  if (!viewer) return `(${live} AND ${people} AND ${alias}.visibility='public')`;
  const id = bind(viewer.id);
  return `(${live} AND ${people} AND (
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
    const draft = entity === "RideComment"
      ? `(ride_comments.community_private IS NOT TRUE${viewer ? ` OR ride_comments.created_by_id=${bind(viewer.id)}` : ""}) AND ` : "";
    return `(${draft}${notBlockedSql(viewer, bind, `${table}.created_by_id`)} AND EXISTS (SELECT 1 FROM rides visible_ride WHERE visible_ride.id=${table}.ride_id AND ${rideAccessSql(viewer, bind, "visible_ride")}))`;
  }
  if (entity === "Friendship") {
    if (!viewer) return "FALSE";
    if (viewer.role === "admin") return null;
    const id = bind(viewer.id);
    return `((created_by_id=${id} OR recipient_id=${id}) AND ${notBlockedSql(viewer, bind, "friendships.requester_id")} AND ${notBlockedSql(viewer, bind, "friendships.recipient_id")})`;
  }
  if (entity === "Rider") return profileAccessSql(viewer, bind, "riders.created_by_id");
  if (entity === "Motorcycle") return `(${profileAccessSql(viewer, bind, "motorcycles.created_by_id")} AND ${unlockedBikeSql()})`;
  // Events are explicitly public in nearby/shared-event views. Use the same
  // block policy here so a public event or one's own RSVP cannot disappear
  // solely because the host/attendee has not enabled profile discovery.
  if (entity === "Event") return notBlockedSql(viewer, bind, "events.created_by_id");
  if (entity === "EventRsvp") {
    const attendee = viewer
      ? `(event_rsvps.created_by_id=${bind(viewer.id)} OR ${profileAccessSql(viewer, bind, "event_rsvps.created_by_id")})`
      : profileAccessSql(viewer, bind, "event_rsvps.created_by_id");
    return `(${attendee} AND EXISTS(
      SELECT 1 FROM events e WHERE e.id=event_rsvps.event_id AND ${notBlockedSql(viewer, bind, "e.created_by_id")}))`;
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
  return `(${owner}${linkedMediaAccessSql(profileAccessSql(viewer, bind, "m.created_by_id"), rideAccessSql(viewer, bind, "photo_ride"))})`;
}

/**
 * Audience classes, not fabricated users. A Crew preview assumes an accepted,
 * unblocked friend of this owner, with no special relationship to other owners.
 * Only the candidate ride's audience is substituted, in a read-only expression.
 */
export function previewMediaAccessSql(ownerId: string, rideId: string, audience: "public" | "crew", bind: Bind): string {
  const owner = bind(ownerId), ride = bind(rideId), choice = bind(audience);
  const crew = audience === "crew";
  const profile = (column: string) => `(${communityVisibleSql(column, null)} AND (
    ${crew ? `${column}=${owner} OR ` : ""}${adultProfileSql(column)}))`;
  const alias = "photo_ride", creator = `${alias}.created_by_id`;
  const visibility = `(CASE WHEN ${alias}.id=${ride} AND ${creator}=${owner} THEN ${choice} ELSE ${alias}.visibility END)`;
  const access = `(${liveRideSql(alias)} AND ${profile(creator)} AND (
    ${visibility}='public'${crew ? ` OR (${creator}=${owner} AND ${visibility}='crew')` : ""}))`;
  return linkedMediaAccessSql(profile("m.created_by_id"), access);
}

/** Keep restrictive cross-reference behavior identical for live reads and previews. */
function linkedMediaAccessSql(profile: string, rideAccess: string): string {
  const linked = (alias: string) => `EXISTS (SELECT 1 FROM unnest(${alias}.photos) photo WHERE ${mediaReferenceSql("photo", "m.id")})`;
  // A photo shared across audiences inherits the most restrictive linked ride.
  // Otherwise a public profile/road could accidentally bypass a private ride's audience.
  return `(${profile} AND
    NOT EXISTS (SELECT 1 FROM rides photo_ride WHERE ${linked("photo_ride")} AND NOT ${rideAccess})
    AND (
      EXISTS (SELECT 1 FROM rides linked_ride WHERE ${linked("linked_ride")})
      OR EXISTS (SELECT 1 FROM riders WHERE ${mediaReferenceSql("riders.avatar_url", "m.id")})
      OR EXISTS (SELECT 1 FROM motorcycles WHERE ${mediaReferenceSql("motorcycles.photo_url", "m.id")})
      OR EXISTS (SELECT 1 FROM roads WHERE ${mediaReferenceSql("roads.photo_url", "m.id")})
      OR EXISTS (SELECT 1 FROM events WHERE ${mediaReferenceSql("events.cover_url", "m.id")})
    )
  )`;
}
