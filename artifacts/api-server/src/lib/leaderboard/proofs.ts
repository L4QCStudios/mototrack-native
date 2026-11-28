import { pool } from "@workspace/db";
import { compareRides, type Point } from "../social/geometry";
import { rawPoints } from "../social/store";
import { logger } from "../logger";

export function eventCorroboration(a: Point[], b: Point[], start: Date, end: Date) {
  const clip = (points: Point[]) => points.filter(p => p.accuracy != null && p.accuracy <= 50 && p.t >= +start && p.t <= +end);
  const ca = clip(a), cb = clip(b);
  const overlap = Math.max(0, (Math.min(ca.at(-1)?.t ?? 0, cb.at(-1)?.t ?? 0) - Math.max(ca[0]?.t ?? Infinity, cb[0]?.t ?? Infinity)) / 1000);
  const coverage = (p: Point[]) => p.reduce((sum, point, i) => {
    const gap = i ? point.t - p[i - 1].t : 0;
    return sum + (gap > 0 && gap <= 10000 && !point.breakBefore ? gap / 1000 : 0);
  }, 0);
  // Do not iterate years of empty timestamps from sparse/malicious recordings.
  if (overlap < 120 || Math.min(coverage(ca), coverage(cb)) < overlap * .7)
    return { verified: false, overlap: Math.floor(overlap), together: 0 };
  const samples = new Set(ca.map(p => `${p.t}:${p.lat}:${p.lng}`));
  const commonStart = Math.max(ca[0].t, cb[0].t), commonEnd = Math.min(ca.at(-1)!.t, cb.at(-1)!.t);
  if (cb.filter(p => p.t >= commonStart && p.t <= commonEnd).every(p => samples.has(`${p.t}:${p.lat}:${p.lng}`)))
    return { verified: false, overlap: Math.floor(overlap), together: 0 }; // A copied track is not independent corroboration.
  const result = compareRides(ca, cb);
  return { ...result, verified: result.overlap >= 120 && result.together >= 120 && result.together / result.overlap >= .7 };
}

/** Bounded durable work; called by the existing server worker and leaderboard reads.
 * Claim commits before verification, avoiding lock inversions with saved-ride writes.
 * Revisions make a concurrently edited/deleted source fail closed at read time. */
export async function processLeaderboardJobs(limit = 3) {
  for (let n = 0; n < limit; n++) {
    const job = (await pool.query(`UPDATE leaderboard_event_jobs SET locked_until=now()+interval '2 minutes'
      WHERE event_id=(SELECT event_id FROM leaderboard_event_jobs WHERE due_at<=now()
        AND (locked_until IS NULL OR locked_until<now()) ORDER BY due_at,event_id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING *`)).rows[0];
    if (!job) break;
    try {
      const pairs = (await pool.query(`SELECT row_to_json(h) AS host,row_to_json(a) AS attendee,
          e.starts_at,e.ends_at,concat(h.id,':',a.id) AS cursor
        FROM events e JOIN rides h ON h.event_id=e.id AND h.created_by_id=e.created_by_id
        JOIN rides a ON a.event_id=e.id AND a.created_by_id<>h.created_by_id
        WHERE e.id=$1 AND e.starts_at IS NOT NULL AND e.ends_at>e.starts_at
          AND h.social_eligible=true AND a.social_eligible=true AND h.is_deleted=false AND a.is_deleted=false
          AND e.created_date<=h.started_at AND e.created_date<=a.started_at
          AND h.started_at<e.ends_at AND h.ended_at>e.starts_at
          AND a.started_at<h.ended_at AND a.ended_at>h.started_at
          AND EXISTS(SELECT 1 FROM event_rsvps r WHERE r.event_id=e.id AND r.created_by_id=a.created_by_id AND r.created_date<=a.started_at)
          AND NOT EXISTS(SELECT 1 FROM rider_blocks b WHERE (b.owner_id=h.created_by_id AND b.target_id=a.created_by_id)
            OR (b.target_id=h.created_by_id AND b.owner_id=a.created_by_id))
          AND NOT EXISTS(SELECT 1 FROM leaderboard_event_proofs p WHERE p.event_id=e.id
            AND p.host_ride_id=h.id AND p.attendee_ride_id=a.id AND p.host_revision=h.leaderboard_revision
            AND p.attendee_revision=a.leaderboard_revision AND p.event_start=e.starts_at AND p.event_end=e.ends_at)
          AND concat(h.id,':',a.id)>$2 ORDER BY concat(h.id,':',a.id) LIMIT 9`, [job.event_id, job.cursor])).rows;
      for (const pair of pairs.slice(0, 8)) {
        const [a, b] = await Promise.all([rawPoints(pool, pair.host), rawPoints(pool, pair.attendee)]);
        const match = eventCorroboration(a, b, pair.starts_at, pair.ends_at);
        if (!match.verified) continue;
        await pool.query(`INSERT INTO leaderboard_event_proofs
          (event_id,host_ride_id,attendee_ride_id,host_revision,attendee_revision,event_start,event_end,together_seconds,overlap_seconds)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
          ON CONFLICT(event_id,host_ride_id,attendee_ride_id) DO UPDATE SET
            host_revision=EXCLUDED.host_revision,attendee_revision=EXCLUDED.attendee_revision,
            event_start=EXCLUDED.event_start,event_end=EXCLUDED.event_end,
            together_seconds=EXCLUDED.together_seconds,overlap_seconds=EXCLUDED.overlap_seconds,verified_at=now()`,
        [job.event_id, pair.host.id, pair.attendee.id, pair.host.leaderboard_revision, pair.attendee.leaderboard_revision,
          pair.starts_at, pair.ends_at, match.together, match.overlap]);
      }
      if (pairs.length > 8) await pool.query(`UPDATE leaderboard_event_jobs SET cursor=$3,locked_until=NULL,due_at=now()
        WHERE event_id=$1 AND generation=$2`, [job.event_id, job.generation, pairs[7].cursor]);
      else await pool.query("DELETE FROM leaderboard_event_jobs WHERE event_id=$1 AND generation=$2", [job.event_id, job.generation]);
    } catch (error: any) {
      if (error.code === "23503") await pool.query("DELETE FROM leaderboard_event_jobs WHERE event_id=$1 AND generation=$2", [job.event_id, job.generation]);
      else {
        await pool.query("UPDATE leaderboard_event_jobs SET locked_until=NULL,due_at=now()+interval '1 minute' WHERE event_id=$1 AND generation=$2", [job.event_id, job.generation]);
        logger.warn({ code: "LEADERBOARD_VERIFICATION_RETRY" }, "Event verification will retry");
      }
    }
  }
}
