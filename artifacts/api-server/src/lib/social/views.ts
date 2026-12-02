import { pool } from "@workspace/db";
import { publicEvent } from "../official-events";
import type { Viewer } from "../ride-access";
import { rideAccessSql, profileAccessSql, notBlockedSql } from "../ride-access";
import type { Row } from "../redline-models";
import { liveRideNotificationSql } from "./ride-notifications";
import { privacy, zones, rider, serializeRide, fail, canReadRide, type Sql } from "./store";
export async function visibleRides(c: Sql, viewer: Viewer, column: "group_id" | "event_id", id: string) {
  const values: unknown[] = [id];
  const access = rideAccessSql(viewer, x => { values.push(x); return "$" + values.length; }, "r");
  const group = column === "group_id" ? `EXISTS(SELECT 1 FROM ride_group_members gm WHERE gm.ride_id=r.id AND gm.group_id=$1 AND gm.status='confirmed')` : "r.event_id=$1";
  return (await c.query(`SELECT r.* FROM rides r WHERE ${group} AND r.social_eligible=true AND ${access} ORDER BY r.created_date DESC LIMIT 200`, values)).rows;
}
export async function groupView(c: Sql, id: string, viewer: Viewer) {
  const g = (await c.query("SELECT * FROM ride_groups WHERE id=$1", [id])).rows[0];
  if (!g) return null;
  const all = (await c.query("SELECT * FROM ride_group_members WHERE group_id=$1 ORDER BY user_id", [id])).rows;
  const me = all.find(m => m.user_id === viewer?.id);
  const vals: unknown[] = [g.host_id];
  const access = notBlockedSql(viewer, v => { vals.push(v); return "$" + vals.length; }, "u.id");
  if (!(await c.query(`SELECT 1 FROM redline_users u WHERE u.id=$1 AND ${access}`, vals)).rowCount) return null;
  const rides = await visibleRides(c, viewer, "group_id", id);
  if (!me && (!rides.length || g.status !== "confirmed")) return null;
  if (g.status !== "confirmed" && +new Date(g.expires_at) <= Date.now()) return null;
  const displayed: Row[] = [];
  const pending = g.source === "detected" && me?.status === "suggested";
  if (pending) { const p = await privacy(c, viewer!.id); if (!p.is_adult || !p.group_tagging) return null; }
  for (const member of all) {
    if (member.status === "declined") continue;
    if (member.status !== "confirmed" && me?.status !== "suggested") continue;
    const p: unknown[] = [member.user_id];
    const filter = me
      ? notBlockedSql(viewer, v => { p.push(v); return "$" + p.length; }, "u.id")
      : profileAccessSql(viewer, v => { p.push(v); return "$" + p.length; }, "u.id");
    if (!(await c.query(`SELECT 1 FROM redline_users u WHERE u.id=$1 AND ${filter}`, p)).rowCount) continue;
    if (!me && !rides.some(r => r.created_by_id === member.user_id)) continue;
    if (pending && member.user_id !== viewer?.id) {
      const p = await privacy(c, member.user_id);
      if (!p.is_adult || !p.group_tagging || !member.ride_id || !me.ride_id ||
        !await canReadRide(c, viewer!.id, member.ride_id) || !await canReadRide(c, member.user_id, me.ride_id)) continue;
    }
    displayed.push(await rider(c, member.user_id));
  }
  const peers = displayed.filter(m => m.user_id !== viewer?.id).map(m => "@" + m.handle);
  if (g.source === "detected" && me?.status === "suggested" && peers.length === 0) return null;
  const shared = await Promise.all(rides.map(r => serializeRide({ ...r, distance_mi: r.social_distance_mi, duration_min: r.social_duration_min }, viewer, c, false, true)));
  return {
    id: g.id, name: g.name, source: g.source, status: g.status, host_id: g.host_id,
    code: viewer?.id === g.host_id && +new Date(g.expires_at) > Date.now() ? g.invite_code : null,
    expires_at: new Date(g.expires_at).toISOString(), my_status: me?.status ?? null,
    prompt: "Looks like you rode with " + (peers.join(", ") || "another rider") + ". Confirm?",
    members: displayed.filter(p => all.some(m => m.user_id === p.user_id && m.status === "confirmed")), rides: shared,
    distance_mi: shared.reduce((n, r) => n + (r.distance_mi ?? 0), 0),
    duration_min: shared.reduce((n, r) => n + (r.duration_min ?? 0), 0),
  };
}
export async function eventView(c: Sql, id: string, viewer: Viewer) {
  const values: unknown[] = [id];
  const access = notBlockedSql(viewer, x => { values.push(x); return "$" + values.length; }, "e.created_by_id");
  const event = (await c.query(`SELECT e.* FROM events e WHERE (e.id=$1 OR e.invite_code=$1) AND ${access}`, values)).rows[0];
  if (!event) fail(404, "Event not found.");
  const rides = await visibleRides(c, viewer, "event_id", event.id);
  const members = await Promise.all([...new Set<string>(rides.map(r => r.created_by_id))].map(id => rider(c, id)));
  const shared = await Promise.all(rides.map(r => serializeRide({ ...r, distance_mi: r.social_distance_mi, duration_min: r.social_duration_min }, viewer, c, false, true)));
  return { event: publicEvent({ ...event, event_date: typeof event.event_date === "string" ? event.event_date : event.event_date.toISOString().slice(0, 10) }, viewer),
    rides: shared, members,
    distance_mi: shared.reduce((sum, r) => sum + (r.distance_mi ?? 0), 0),
    duration_min: shared.reduce((sum, r) => sum + (r.duration_min ?? 0), 0) };
}
export async function encounters(c: Sql, rideId: string, userId: string) {
  const mine = (await c.query("SELECT * FROM rides WHERE id=$1 AND is_deleted=false", [rideId])).rows[0];
  if (!mine) fail(404, "Ride not found.");
  if (mine.created_by_id !== userId) fail(403, "Only you can see riders you passed.");
  if (!mine.social_eligible || !(await privacy(c, userId)).is_adult) return [];
  const values: unknown[] = [rideId, userId];
  const access = rideAccessSql({ id: userId }, x => { values.push(x); return "$" + values.length; }, "r");
  const found = (await c.query(`SELECT e.*,r.id AS other_ride,r.created_by_id,r.motorcycle_label,
    EXISTS(SELECT 1 FROM rider_follows f WHERE f.owner_id=$2 AND f.target_id=r.created_by_id) AS following
    FROM ride_encounters e JOIN rides r ON r.id=CASE WHEN e.ride_a=$1 THEN e.ride_b ELSE e.ride_a END
    JOIN privacy_settings p ON p.owner_id=r.created_by_id
    WHERE (e.ride_a=$1 OR e.ride_b=$1) AND r.social_eligible=true AND p.passed_discovery=true
    AND p.birth_date<=CURRENT_DATE-interval '18 years' AND ${access}
    AND NOT EXISTS(SELECT 1 FROM ride_group_members a JOIN ride_group_members b ON a.group_id=b.group_id
      JOIN ride_groups g ON g.id=a.group_id WHERE a.ride_id=$1 AND b.ride_id=r.id AND a.status='confirmed' AND b.status='confirmed' AND g.status='confirmed')
    ORDER BY e.occurred_at DESC LIMIT 100`, values)).rows;
  const seen = new Set<string>(), result: Row[] = [];
  for (const e of found) {
    if (seen.has(e.created_by_id)) continue;
    seen.add(e.created_by_id);
    result.push({ id: e.ride_a + ":" + e.ride_b, rider: await rider(c, e.created_by_id, e.motorcycle_label),
      // Exact time plus the viewer's own raw route would reconstruct a pass pin.
      at: new Date(Math.floor(+new Date(e.occurred_at) / 900000) * 900000).toISOString(),
      coarse_place: e.coarse_place, following: e.following });
    if (result.length >= 20) break;
  }
  return result;
}
export async function state(userId: string) {
  const groups: Row[] = [], suggestions: Row[] = [];
  const own = (await pool.query(`SELECT g.id FROM ride_groups g JOIN ride_group_members m ON m.group_id=g.id
    WHERE m.user_id=$1 AND m.status<>'declined' AND (g.status='confirmed' OR g.expires_at>now()) ORDER BY g.created_at DESC LIMIT 60`, [userId])).rows;
  for (const { id } of own) {
    const group = await groupView(pool, id, { id: userId });
    if (group) (group.my_status === "suggested" ? suggestions : groups).push(group);
  }
  const blockIds = (await pool.query("SELECT target_id FROM rider_blocks WHERE owner_id=$1", [userId])).rows;
  const following = (await pool.query(`SELECT f.target_id FROM rider_follows f WHERE f.owner_id=$1 AND NOT EXISTS(
    SELECT 1 FROM rider_blocks b WHERE (b.owner_id=$1 AND b.target_id=f.target_id) OR (b.target_id=$1 AND b.owner_id=f.target_id))`, [userId])).rows.map(r => r.target_id);
  const notifications = (await pool.query(`SELECT n.id,n.kind,n.message,n.target_id,n.created_at,n.read FROM social_notifications n
    WHERE n.owner_id=$1 AND ${liveRideNotificationSql}
    AND NOT EXISTS(SELECT 1 FROM community_restrictions safety WHERE safety.user_id=n.actor_id AND safety.active=true)
    AND NOT EXISTS(SELECT 1 FROM rider_blocks b WHERE
      (b.owner_id=$1 AND b.target_id=n.actor_id) OR (b.target_id=$1 AND b.owner_id=n.actor_id))
    AND (n.kind<>'group' OR EXISTS(SELECT 1 FROM ride_group_members m JOIN ride_groups g ON g.id=m.group_id
      WHERE m.group_id=n.target_id AND m.user_id=$1 AND m.status='suggested' AND g.expires_at>now()))
    ORDER BY n.created_at DESC LIMIT 50`, [userId])).rows.filter(n => n.kind !== "group" || suggestions.some(g => g.id === n.target_id));
  return { owner_id: userId, settings: await privacy(pool, userId), zones: await zones(pool, userId),
    blocks: await Promise.all(blockIds.map(r => rider(pool, r.target_id))), groups, suggestions, following, notifications };
}
