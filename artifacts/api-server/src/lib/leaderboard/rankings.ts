import { pool } from "@workspace/db";
import { adult } from "../social/geometry";

export async function leaderboardMembership(owner: string) {
  const p = (await pool.query(`SELECT p.birth_date,m.opt_in FROM redline_users u
    LEFT JOIN privacy_settings p ON p.owner_id=u.id LEFT JOIN leaderboard_members m ON m.owner_id=u.id WHERE u.id=$1`, [owner])).rows[0];
  const eligibility = !p?.birth_date ? "age_required" : adult(p.birth_date) ? "ready" : "adult_only";
  return { opt_in: !!p?.opt_in, eligibility };
}

const rides = `SELECT r.id AS claim_id,r.created_by_id AS owner_id,r.started_at AS s,r.ended_at AS e,r.ended_at AS occurred_at
  FROM rides r WHERE r.social_eligible=true AND r.is_deleted=false
    AND r.created_by_id IN (SELECT owner_id FROM cohort)
    AND r.started_at<r.ended_at AND r.ended_at<=now()`;
const events = `SELECT e.id AS claim_id,e.created_by_id AS owner_id,min(h.started_at) AS s,max(h.ended_at) AS e,e.ends_at AS occurred_at
  FROM leaderboard_event_proofs p JOIN events e ON e.id=p.event_id
  JOIN rides h ON h.id=p.host_ride_id JOIN rides a ON a.id=p.attendee_ride_id
  WHERE e.ends_at<=now() AND e.starts_at=p.event_start AND e.ends_at=p.event_end
    AND p.together_seconds>=120 AND p.overlap_seconds>=120 AND p.together_seconds>=p.overlap_seconds*.7
    AND e.created_by_id IN (SELECT owner_id FROM cohort)
    AND e.created_by_id=h.created_by_id AND h.created_by_id<>a.created_by_id
    AND h.event_id=e.id AND a.event_id=e.id AND h.is_deleted=false AND a.is_deleted=false
    AND h.social_eligible=true AND a.social_eligible=true
    AND h.leaderboard_revision=p.host_revision AND a.leaderboard_revision=p.attendee_revision
    AND e.created_date<=h.started_at AND e.created_date<=a.started_at
    AND EXISTS(SELECT 1 FROM event_rsvps r WHERE r.event_id=e.id AND r.created_by_id=a.created_by_id AND r.created_date<=a.started_at)
    AND NOT EXISTS(SELECT 1 FROM rider_blocks b WHERE (b.owner_id=h.created_by_id AND b.target_id=a.created_by_id)
      OR (b.target_id=h.created_by_id AND b.owner_id=a.created_by_id))
  GROUP BY e.id,e.created_by_id,e.ends_at`;

export async function usageRankings(owner: string, category: "rides" | "events", period: "month" | "all") {
  const now = new Date(), start = period === "month" ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) : null;
  const end = start ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) : null;
  // Coalesce overlapping recordings/claims into physical sessions BEFORE applying
  // the calendar filter. Replays, overlapping duplicate IDs, and a chain of
  // overlapping event claims cannot multiply the public count.
  return (await pool.query(`WITH cohort AS (
      SELECT m.owner_id FROM leaderboard_members m JOIN privacy_settings p ON p.owner_id=m.owner_id
      WHERE m.opt_in=true AND p.birth_date>=date '1900-01-01' AND p.birth_date<=CURRENT_DATE-interval '18 years'
      UNION SELECT $3::text), source AS (${category === "rides" ? rides : events}),
    preceding AS (SELECT *,max(e) OVER(PARTITION BY owner_id ORDER BY s,e,occurred_at,claim_id
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS previous_end FROM source),
    marked AS (SELECT *,CASE WHEN previous_end IS NULL OR s>=previous_end THEN 1 ELSE 0 END AS fresh FROM preceding),
    numbered AS (SELECT *,sum(fresh) OVER(PARTITION BY owner_id ORDER BY s,e,occurred_at,claim_id ROWS UNBOUNDED PRECEDING) AS session FROM marked),
    earned AS (SELECT owner_id,session,min(occurred_at) AS occurred_at FROM numbered GROUP BY owner_id,session),
    scores AS (SELECT owner_id,count(*)::int AS count FROM earned
      WHERE $1::timestamptz IS NULL OR (occurred_at>=$1 AND occurred_at<$2::timestamptz) GROUP BY owner_id),
    visible AS (SELECT s.*,r.id AS rider_id,r.display_name,r.avatar_url FROM scores s
      JOIN leaderboard_members m ON m.owner_id=s.owner_id AND m.opt_in=true
      JOIN riders r ON r.created_by_id=s.owner_id
      JOIN privacy_settings p ON p.owner_id=s.owner_id
      WHERE p.birth_date>=date '1900-01-01' AND p.birth_date<=CURRENT_DATE-interval '18 years'),
    ranked AS (SELECT *,rank() OVER(ORDER BY count DESC)::int AS rank FROM visible),
    readable AS (SELECT * FROM ranked WHERE NOT EXISTS(SELECT 1 FROM community_restrictions safety
      WHERE safety.user_id=ranked.owner_id AND safety.active=true) AND NOT EXISTS(SELECT 1 FROM rider_blocks b
      WHERE (b.owner_id=$3 AND b.target_id=ranked.owner_id) OR (b.target_id=$3 AND b.owner_id=ranked.owner_id)))
    SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object('rider_id',rider_id,'display_name',display_name,
      'avatar_url',avatar_url,'rank',rank,'count',count) ORDER BY rank,lower(display_name),rider_id)
      FROM (SELECT * FROM readable ORDER BY rank,lower(display_name),rider_id LIMIT 5) top),'[]'::jsonb) AS entries,
      jsonb_build_object('count',COALESCE((SELECT count FROM scores WHERE owner_id=$3),0),
        'rank',(SELECT rank FROM ranked WHERE owner_id=$3)) AS self`, [start, end, owner])).rows[0];
}
