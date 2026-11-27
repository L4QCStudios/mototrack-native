import type { Row } from "../redline-models";
import { fail, isBlocked, type Sql } from "./store";
import { syncGroupStatus } from "./actions";
export async function validateAssociations(c: Sql, data: Row, user: string) {
  if (data.group_id) {
    const g = (await c.query(`SELECT g.* FROM ride_groups g JOIN ride_group_members m ON m.group_id=g.id
      WHERE g.id=$1 AND m.user_id=$2 AND m.status='confirmed'`, [data.group_id, user])).rows[0];
    if (!g || await isBlocked(c, user, g.host_id)) fail(400, "Join or confirm this group before linking your ride.");
  }
  if (data.event_id) {
    const e = (await c.query("SELECT * FROM events WHERE id=$1", [data.event_id])).rows[0];
    if (!e || await isBlocked(c, user, e.created_by_id)) fail(400, "Event not found.");
    const going = await c.query("SELECT 1 FROM event_rsvps WHERE event_id=$1 AND created_by_id=$2", [e.id, user]);
    if (e.created_by_id !== user && !going.rowCount) fail(400, "RSVP to this event before linking your ride.");
  }
}
export async function attachGroup(c: Sql, ride: Row, owner: string) {
  if (!ride.group_id || !ride.social_eligible) return;
  await c.query("UPDATE ride_group_members SET ride_id=$3 WHERE group_id=$1 AND user_id=$2 AND status='confirmed'", [ride.group_id, owner, ride.id]);
  await syncGroupStatus(c, ride.group_id);
}
