import type { PoolClient } from "pg";
import type { Row } from "./redline-models";

export const OFFICIAL_EVENT_PUBLISHER_ID = "mototrack-official";
type Publisher = { id: string; role?: string; can_publish_official_events?: boolean } | null;
export const canPublishOfficialEvents = (user: Publisher) => user?.can_publish_official_events === true;

export async function requireOfficialPublisher(client: Pick<PoolClient, "query">, id: string) {
  // Hold the grant stable through publication; a prior identity snapshot is not
  // sufficient after asynchronous content screening.
  const user = (await client.query(
    "SELECT can_publish_official_events FROM redline_users WHERE id=$1 FOR SHARE", [id],
  )).rows[0];
  if (!user?.can_publish_official_events)
    throw Object.assign(new Error("Official MotoTrack publishing is not available for this account."), { status: 403 });
}

export function publicEvent(row: Row, viewer: Publisher) {
  const official = row.is_official === true;
  const canManage = !!viewer && (official
    ? viewer.id === row.created_by_id && canPublishOfficialEvents(viewer)
    : viewer.id === row.created_by_id || viewer.role === "admin");
  return {
    ...row, is_official: official, can_manage: canManage,
    ...(official ? {
      created_by_id: OFFICIAL_EVENT_PUBLISHER_ID,
      organizer_id: OFFICIAL_EVENT_PUBLISHER_ID, organizer_name: "MotoTrack",
    } : {}),
  };
}

/** Call only after the generic entity field allowlist has validated `field`. */
export function publicEventColumn(field: string) {
  if (field === "created_by_id" || field === "organizer_id")
    return `(CASE WHEN is_official THEN '${OFFICIAL_EVENT_PUBLISHER_ID}' ELSE "${field}" END)`;
  if (field === "organizer_name")
    return `(CASE WHEN is_official THEN 'MotoTrack' ELSE organizer_name END)`;
  return `"${field}"`;
}

export function checkEventPublisherUpdate(before: Row, data: Row, user: Publisher) {
  if (data.is_official !== undefined && data.is_official !== (before.is_official === true))
    throw Object.assign(new Error("Choose the event publisher when creating the event. It cannot change after posting."), { status: 400 });
  if (before.is_official && !canPublishOfficialEvents(user))
    throw Object.assign(new Error("Official MotoTrack publishing is not available for this account."), { status: 403 });
  // Publisher identity is server-owned on both personal and official posts.
  delete data.organizer_id;
  delete data.organizer_name;
}
