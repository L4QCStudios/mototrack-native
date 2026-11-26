import { pool } from "@workspace/db";
import type { PoolClient } from "pg";
import { trustedPairs, routeTiles, matchSegments, novelLength, score, type Point } from "./discovery-geometry";
import { getRoadTile } from "./discovery-provider";
import { logger } from "./logger";

type Ride = { id: string; created_by_id: string; route_points?: unknown; is_deleted?: boolean };
export async function discoveryTransaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await fn(client); await client.query("COMMIT"); return result; }
  catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
export function usableRide(ride: Ride) {
  return !ride.is_deleted && !ride.id.startsWith("demo-") && !ride.created_by_id.startsWith("demo-") && trustedPairs(ride.route_points).length > 0;
}
export async function enqueueRide(client: PoolClient, ride: Ride) {
  const usable = usableRide(ride);
  return (await client.query(`INSERT INTO discovery_jobs(ride_id,user_id,status,message)
    VALUES($1,$2,$3,$4) ON CONFLICT(ride_id) DO NOTHING RETURNING ride_id`,
  [ride.id, ride.created_by_id, usable ? "pending" : "no_route", usable ?
    "Ride saved. Road matching is queued." : "No usable recorded GPS route. Decorative traces and demo rides never earn discoveries."])).rowCount ?? 0;
}
export async function summaryFor(userId: string) {
  const total = (await pool.query("SELECT COALESCE(sum(length_m),0)::float8 AS meters FROM discovered_segments WHERE user_id=$1", [userId])).rows[0].meters;
  const awards = (await pool.query("SELECT badge_id,earned_at FROM discovery_badges WHERE user_id=$1", [userId])).rows;
  const summary = score(total);
  return { ...summary, badges: summary.badges.map(b => ({ ...b, earned_at: awards.find(a => a.badge_id === b.id)?.earned_at?.toISOString() ?? null })) };
}
export async function processJob(userId: string, rideId: string, loadTile = getRoadTile) {
  const claimed = (await pool.query(`UPDATE discovery_jobs j SET status='processing',updated_at=now(),attempts=attempts+1,
    message='Matching saved GPS to real roads…' WHERE ride_id=$1 AND user_id=$2
    AND (status='pending' OR status='processing' AND updated_at < now()-interval '2 minutes')
    AND EXISTS(SELECT 1 FROM rides r WHERE r.id=j.ride_id AND r.created_by_id=$2 AND NOT r.is_deleted) RETURNING *`, [rideId, userId])).rows[0];
  if (!claimed) return;
  try {
    const ride = (await pool.query("SELECT id,created_by_id,route_points,is_deleted FROM rides WHERE id=$1 AND created_by_id=$2", [rideId, userId])).rows[0];
    if (!ride || !usableRide(ride)) {
      await pool.query("UPDATE discovery_jobs SET status='no_route',message='No usable recorded GPS route to match.',updated_at=now() WHERE ride_id=$1 AND user_id=$2", [rideId, userId]);
      return;
    }
    const pairs = trustedPairs(ride.route_points), tiles = routeTiles(pairs), completed = new Set<string>(claimed.completed_tiles);
    for (const tile of tiles.filter(t => !completed.has(t.id)).slice(0, 4)) {
      const data = await loadTile(tile);
      const pad = .003, b = tile.bounds;
      const local = pairs.filter(pair => pair.some(p => p.lat >= b.south-pad && p.lat <= b.north+pad && p.lng >= b.west-pad && p.lng <= b.east+pad));
      const matches = matchSegments(local, data.segments);
      await discoveryTransaction(async client => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`discovery:${userId}`]);
        const live = (await client.query("SELECT id FROM rides WHERE id=$1 AND created_by_id=$2 AND NOT is_deleted FOR SHARE", [rideId, userId])).rows.length;
        if (!live) throw new Error("Ride deleted before road matching finished.");
        let added = 0;
        if (matches.length) {
          const history = (await client.query(`SELECT segment_id,geometry FROM discovered_segments WHERE user_id=$1
            AND (geometry->'a'->>'lat')::float8 BETWEEN $2 AND $3 AND (geometry->'a'->>'lng')::float8 BETWEEN $4 AND $5`,
          [userId,b.south-.003,b.north+.003,b.west-.003,b.east+.003])).rows;
          const knownIds = new Set(history.map(row=>row.segment_id));
          const evidence = history.map(row=>row.geometry as {a:Point;b:Point});
          const credits = matches.map(segment=>{
            const length_m = knownIds.has(segment.id) ? 0 : novelLength(segment,evidence);
            evidence.push({a:segment.a,b:segment.b});
            return {...segment,length_m};
          });
          const inserted = await client.query(`INSERT INTO discovered_segments(user_id,segment_id,length_m,geometry)
            SELECT $1,x.id,x.length_m,jsonb_build_object('a',x.a,'b',x.b,'edge_id',x.edge_id,'name',x.name)
            FROM jsonb_to_recordset($2::jsonb) AS x(id text,length_m float8,a jsonb,b jsonb,edge_id text,name text)
            ON CONFLICT(user_id,segment_id) DO NOTHING RETURNING length_m`, [userId, JSON.stringify(credits)]);
          added = inserted.rows.reduce((sum, row) => sum + row.length_m, 0);
        }
        completed.add(tile.id);
        await client.query("UPDATE discovery_jobs SET completed_tiles=$3,new_meters=new_meters+$4,updated_at=now() WHERE ride_id=$1 AND user_id=$2",
          [rideId, userId, JSON.stringify([...completed]), added]);
        const total = (await client.query("SELECT COALESCE(sum(length_m),0)::float8 AS meters FROM discovered_segments WHERE user_id=$1", [userId])).rows[0].meters;
        for (const badge of score(total).badges.filter(b => b.earned)) {
          await client.query("INSERT INTO discovery_badges(user_id,badge_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [userId, badge.id]);
        }
      });
    }
    const remaining = tiles.filter(t => !completed.has(t.id)).length;
    await pool.query("UPDATE discovery_jobs SET status=$3,message=$4,updated_at=now() WHERE ride_id=$1 AND user_id=$2", [rideId, userId,
      remaining ? "pending" : "complete", remaining ? `${remaining} road areas remain. Continue matching when stopped.` :
        "Road matching finished. Only confidently traveled unique segments were credited; uncertain GPS and repeat roads were skipped."]);
  } catch (error) {
    await pool.query("UPDATE discovery_jobs SET status='pending',message=$3,updated_at=now() WHERE ride_id=$1 AND user_id=$2",
      [rideId, userId, `${error instanceof Error ? error.message : "Road matching is unavailable."} Retry matching; do not save the ride again.`.slice(0, 600)]);
  }
}
const running = new Set<string>();
export function kickDiscovery(userId: string) {
  if (running.has(userId)) return;
  running.add(userId);
  void (async () => {
    // Finite worker batch. Durable pending jobs survive restarts and have an explicit continue action.
    const jobs = (await pool.query(`SELECT j.ride_id FROM discovery_jobs j JOIN rides r ON r.id=j.ride_id
      WHERE j.user_id=$1 AND NOT r.is_deleted AND (j.status='pending' OR j.status='processing' AND j.updated_at<now()-interval '2 minutes')
      ORDER BY j.updated_at LIMIT 2`, [userId])).rows;
    for (const job of jobs) await processJob(userId, job.ride_id);
  })().catch(error => logger.error({ err: error }, "Discovery batch failed; saved rides remain intact"))
    .finally(() => running.delete(userId));
}
export async function discoveryState(userId: string) {
  const jobs = (await pool.query(`SELECT j.ride_id,j.status,j.message,j.new_meters FROM discovery_jobs j JOIN rides r ON r.id=j.ride_id
    WHERE j.user_id=$1 AND NOT r.is_deleted ORDER BY j.updated_at DESC LIMIT 50`, [userId])).rows;
  const counts = (await pool.query(`SELECT
    (SELECT count(*)::int FROM discovery_jobs j JOIN rides r ON r.id=j.ride_id WHERE j.user_id=$1 AND NOT r.is_deleted AND j.status IN ('pending','processing')) AS pending_count,
    (SELECT count(*)::int FROM rides r WHERE r.created_by_id=$1 AND NOT r.is_deleted AND r.id NOT LIKE 'demo-%'
      AND jsonb_array_length(r.route_points)>=3 AND NOT EXISTS(SELECT 1 FROM discovery_jobs j WHERE j.ride_id=r.id)) AS backfill_count`, [userId])).rows[0];
  const latest = (await pool.query(`SELECT id,created_by_id,jsonb_path_query_array(route_points,'$[last - 31 to last]') AS route_points FROM rides WHERE created_by_id=$1 AND NOT is_deleted
    AND id NOT LIKE 'demo-%' AND jsonb_array_length(route_points)>=3 ORDER BY created_date DESC LIMIT 5`, [userId])).rows;
  let center: Point | null = null;
  for (const ride of latest) {
    if (!usableRide(ride)) continue;
    const p = trustedPairs(ride.route_points).at(-1)?.[1];
    if (p) { center = { lat: p.lat, lng: p.lng }; break; }
  }
  return { summary: await summaryFor(userId), jobs, ...counts, center };
}
