import type { PoolClient } from "pg";
import { GetPersonalStatsResponse } from "@workspace/api-zod";
import type { z } from "zod/v4";

type PersonalRideStats = z.infer<typeof GetPersonalStatsResponse>;
type PersonalStatsPeriod = PersonalRideStats["months"][number];
type Month = PersonalStatsPeriod & { paired_miles: number; paired_minutes: number };

/** Aggregate only the narrow metric columns in PostgreSQL, never route/photo payloads. */
export async function personalStats(db: Pick<PoolClient, "query">, owner: string): Promise<PersonalRideStats> {
  const { rows } = await db.query<Month>(`
    WITH eligible AS MATERIALIZED (
      SELECT id,title,ride_date,created_date,COALESCE(ride_type,'Other') AS ride_type,
        to_char(ride_date,'YYYY-MM') AS month,
        COALESCE(distance_mi,0) AS distance_mi,COALESCE(duration_min,0) AS duration_min,
        CASE WHEN distance_mi >= 0 AND distance_mi < 'Infinity'::float8
          AND duration_min > 0 AND duration_min < 'Infinity'::float8 THEN distance_mi ELSE 0 END AS paired_miles,
        CASE WHEN distance_mi >= 0 AND distance_mi < 'Infinity'::float8
          AND duration_min > 0 AND duration_min < 'Infinity'::float8 THEN duration_min ELSE 0 END AS paired_minutes
      FROM rides WHERE created_by_id=$1 AND is_deleted=false
    ), totals AS (
      SELECT month,count(*)::int AS ride_count,sum(distance_mi) AS distance_mi,
        sum(duration_min) AS duration_min,sum(paired_miles) AS paired_miles,sum(paired_minutes) AS paired_minutes
      FROM eligible GROUP BY month
    ), type_totals AS (
      SELECT month,ride_type,sum(distance_mi) AS distance_mi FROM eligible GROUP BY month,ride_type
    ), types AS (
      -- Aggregate the complete type breakdown once, not a correlated scan of
      -- the entire materialized history for every returned month.
      SELECT month,jsonb_agg(jsonb_build_object('ride_type',ride_type,'distance_mi',distance_mi)
        ORDER BY distance_mi DESC,ride_type) AS ride_types
      FROM type_totals GROUP BY month
    ), longest AS (
      SELECT DISTINCT ON (month) month,id,title,distance_mi
      FROM eligible ORDER BY month,distance_mi DESC,ride_date DESC,created_date DESC,id DESC
    )
    SELECT t.month AS key,t.ride_count,t.distance_mi,t.duration_min,t.paired_miles,t.paired_minutes,
      CASE WHEN t.paired_minutes>0 THEN t.paired_miles*60/t.paired_minutes ELSE NULL END AS average_mph,
      jsonb_build_object('id',l.id,'title',l.title,'distance_mi',l.distance_mi) AS longest,
      r.ride_types
    FROM totals t JOIN longest l ON l.month=t.month JOIN types r ON r.month=t.month ORDER BY t.month DESC
  `, [owner]);
  const seasons = new Map<string, Month>();
  for (const month of rows) {
    const year = Number(month.key.slice(0, 4)), m = Number(month.key.slice(5));
    // Keys identify the starting month: Jan/Feb belong to the previous December.
    const key = m < 3 ? `${year - 1}-12` : `${year}-${String(m >= 12 ? 12 : m >= 9 ? 9 : m >= 6 ? 6 : 3).padStart(2, "0")}`;
    let season = seasons.get(key);
    if (!season) {
      season = { key, ride_count: 0, distance_mi: 0, duration_min: 0, paired_miles: 0, paired_minutes: 0, average_mph: null, longest: null, ride_types: [] };
      seasons.set(key, season);
    }
    season.ride_count += month.ride_count;
    season.distance_mi += month.distance_mi;
    season.duration_min += month.duration_min;
    season.paired_miles += month.paired_miles;
    season.paired_minutes += month.paired_minutes;
    if (!season.longest || (month.longest && month.longest.distance_mi > season.longest.distance_mi)) season.longest = month.longest;
    for (const type of month.ride_types) {
      const existing = season.ride_types.find(t => t.ride_type === type.ride_type);
      if (existing) existing.distance_mi += type.distance_mi;
      else season.ride_types.push({ ...type });
    }
  }
  const clean = ({ paired_miles, paired_minutes, ...period }: Month): PersonalStatsPeriod => ({
    ...period,
    average_mph: paired_minutes > 0 ? paired_miles * 60 / paired_minutes : null,
    ride_types: [...period.ride_types].sort((a, b) => b.distance_mi - a.distance_mi || a.ride_type.localeCompare(b.ride_type)),
  });
  return {
    owner_id: owner,
    ride_count: rows.reduce((sum, month) => sum + month.ride_count, 0),
    distance_mi: rows.reduce((sum, month) => sum + month.distance_mi, 0),
    months: rows.map(clean),
    seasons: [...seasons.values()].sort((a, b) => b.key.localeCompare(a.key)).map(clean),
  };
}
