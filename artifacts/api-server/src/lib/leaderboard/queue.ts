import type { PoolClient } from "pg";
/** No job is created just for creating an empty event. Same transaction as saving. */
export async function queueLeaderboardEvent(c: Pick<PoolClient, "query">, eventId: unknown) {
  if (typeof eventId !== "string" || !eventId) return;
  await c.query(`INSERT INTO leaderboard_event_jobs(event_id)
    SELECT e.id FROM events e WHERE e.id=$1 AND EXISTS(
      SELECT 1 FROM rides r WHERE r.event_id=e.id AND r.social_eligible=true AND r.is_deleted=false)
    ON CONFLICT(event_id) DO UPDATE SET cursor='',due_at=now(),locked_until=NULL,
      generation=leaderboard_event_jobs.generation+1`, [eventId]);
}
