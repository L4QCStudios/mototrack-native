import { queueLeaderboardEvent } from "../leaderboard/queue";
import { publicEvent } from "../official-events";
import { resolveLanguage, translateFromCatalog, type MessageParameters } from "@workspace/i18n";
import { catalogs } from "@workspace/i18n/catalogs";
import { randomUUID, createHash } from "node:crypto";
import { pool } from "@workspace/db";
import { unlockedBikeSql } from "../garage-access";
import type { PoolClient } from "pg";
import type { Row } from "../redline-models";
import type { Viewer } from "../ride-access";
import { rideAccessSql } from "../ride-access";
import { adult, validPoints, metrics, simplify, sharedLine, outside, overview, RETENTION_MS, LATE_MS, type Point, type LinePoint } from "./geometry";
export type Sql = Pick<PoolClient, "query">;
export const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
export const userHash = (id: string) => createHash("sha256").update(id).digest("hex");
export async function canReadRide(c: Sql, viewerId: string, rideId: string) {
  const args: unknown[] = [rideId];
  const access = rideAccessSql({ id: viewerId }, v => { args.push(v); return "$" + args.length; }, "r");
  return !!(await c.query(`SELECT 1 FROM rides r WHERE r.id=$1 AND ${access}`, args)).rowCount;
}
export async function purgeExpiredRaw(c: Sql, ownerId?: string) {
  const values: unknown[] = [Date.now() - RETENTION_MS];
  if (ownerId) values.push(ownerId);
  const own = ownerId ? " AND r.created_by_id=$2" : "";
  await c.query(`DELETE FROM ride_points p USING rides r WHERE p.ride_id=r.id AND (p.ts<$1 OR r.is_deleted=true)${own}`, values);
  await c.query(`UPDATE rides r SET min_lat=NULL,max_lat=NULL,min_lng=NULL,max_lng=NULL
    WHERE r.ended_at<to_timestamp($1/1000.0) AND r.min_lat IS NOT NULL${own}`, values);
}
export async function inTransaction<T>(fn: (c: PoolClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    const c = await pool.connect();
    try { await c.query("BEGIN"); const result = await fn(c); await c.query("COMMIT"); return result; }
    catch (e: any) {
      await c.query("ROLLBACK");
      if (attempt >= 2 || !["40P01", "40001"].includes(e.code)) throw e;
    } finally { c.release(); }
  }
}
export async function lockPeople(c: Sql, ids: string[]) {
  await c.query("SELECT id FROM redline_users WHERE id=ANY($1::text[]) ORDER BY id FOR KEY SHARE", [ids]);
  for (const id of [...new Set(ids)].sort()) await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["social:" + id]);
}
export async function privacy(c: Sql, id: string) {
  const row = (await c.query("SELECT * FROM privacy_settings WHERE owner_id=$1", [id])).rows[0] ?? {};
  const birth = row.birth_date instanceof Date ? row.birth_date.toISOString().slice(0, 10) : row.birth_date ?? null;
  return { group_tagging: row.group_tagging ?? true, passed_discovery: row.passed_discovery ?? false,
    onboarding_done: row.onboarding_done ?? false, is_adult: adult(birth), birth_date: birth };
}
export async function zones(c: Sql, id: string) {
  return (await c.query("SELECT id,label,lat,lng,radius_m FROM privacy_zones WHERE owner_id=$1 ORDER BY id", [id])).rows;
}
export async function isBlocked(c: Sql, a: string, b: string) {
  return !!(await c.query(`SELECT 1 FROM rider_blocks WHERE (owner_id=$1 AND target_id=$2) OR (owner_id=$2 AND target_id=$1)
    UNION ALL SELECT 1 FROM community_restrictions WHERE user_id IN($1,$2) AND active=true LIMIT 1`, [a, b])).rowCount;
}
export async function rider(c: Sql, id: string, bike?: string) {
  const r = (await c.query(`SELECT r.display_name,r.handle,r.avatar_url,
    (SELECT nickname||' · '||make||' '||model FROM motorcycles WHERE created_by_id=r.created_by_id AND ${unlockedBikeSql()} ORDER BY is_primary DESC,created_date ASC,id ASC LIMIT 1) AS bike
    FROM riders r WHERE created_by_id=$1 AND NOT EXISTS(
      SELECT 1 FROM community_restrictions safety WHERE safety.user_id=r.created_by_id AND safety.active=true)`, [id])).rows[0];
  return { user_id: id, name: r?.display_name ?? "Rider", handle: r?.handle || "rider",
    avatar: r?.avatar_url || null, bike: bike || r?.bike || null };
}
export async function rawPoints(c: Sql, ride: Row): Promise<Point[]> {
  const rows = (await c.query(`SELECT lat,lng,ts AS t,accuracy,speed,heading,break_before AS "breakBefore"
    FROM ride_points WHERE ride_id=$1 AND ts>=$2 ORDER BY n`, [ride.id, Date.now() - RETENTION_MS])).rows;
  return rows.length ? rows : validPoints(ride.route_points).filter(p => p.t >= Date.now() - RETENTION_MS);
}
function traceOf(points: LinePoint[]) {
  if (points.length < 2) return [];
  const xs = points.map(p => p.lng), ys = points.map(p => p.lat);
  const minX = Math.min(...xs), dx = Math.max(.00001, Math.max(...xs) - minX);
  const minY = Math.min(...ys), dy = Math.max(.00001, Math.max(...ys) - minY);
  return points.map(p => ({ x: .05 + .9 * (p.lng - minX) / dx, y: .95 - .9 * (p.lat - minY) / dy,
    ...(p.breakBefore ? { breakBefore: true } : {}) }));
}
/** Used by every legacy and new ride response. Raw data is opt-in AND owner-only. */
export async function serializeRide(row: Row, viewer: Viewer, c: Sql = pool, includeRaw = false, lite = false): Promise<Row> {
  return rideView(row, c, {
    own: viewer?.id === row.created_by_id, includeRaw, lite, revision: viewer?.role === "admin",
  });
}
/** Explicit shared projection: no fabricated viewer identity and no raw-data path. */
export async function sharedRideSnapshot(row: Row, c: Sql = pool): Promise<Row> {
  return rideView(row, c, { own: false });
}
async function rideView(row: Row, c: Sql, options: { own: boolean; includeRaw?: boolean; lite?: boolean; revision?: boolean }): Promise<Row> {
  const { own, includeRaw = false, lite = false, revision = false } = options;
  const base: LinePoint[] = row.simplified_route?.length ? row.simplified_route : simplify(validPoints(row.route_points));
  const privateZones = own ? [] : await zones(c, row.created_by_id);
  const safe = own ? base : sharedLine(base, privateZones);
  const line = lite ? outside(overview(safe), privateZones, 30) : safe;
  const expires = new Date(row.ended_at ?? row.created_date).getTime() + RETENTION_MS;
  const raw = own && includeRaw && expires > Date.now() ? await rawPoints(c, row) : [];
  const clean: Row = { ...row, simplified_route: line, trace: traceOf(line), route_points: raw };
  for (const k of ["idempotency_key", "min_lat", "max_lat", "min_lng", "max_lng", "upload_id", "social_distance_mi", "social_duration_min"]) delete clean[k];
  if (!own) {
    if (!revision) delete clean.visibility_revision;
    delete clean.start_label; delete clean.end_label;
    delete clean.started_at; delete clean.ended_at;
    for (const [key, precision] of [["distance_mi", 10], ["duration_min", 1], ["avg_speed_mph", 1], ["max_speed_mph", 1]] as const)
      if (typeof clean[key] === "number") clean[key] = Math.round(clean[key] * precision) / precision;
  }
  return clean;
}
export async function serializeEntity(entity: string, row: Row, viewer: Viewer, includeRaw = false) {
  if (entity === "Event") return publicEvent(row, viewer);
  if (entity === "Ride") return serializeRide(row, viewer, pool, includeRaw, !includeRaw);
  const result = { ...row };
  if (entity === "Rider" && row.created_by_id !== viewer?.id) delete result.friend_code;
  return result;
}
/** Social-only metrics; intentionally never writes credit/distance/Pro fields. */
export async function indexRide(c: Sql, ride: Row) {
  const points = validPoints(ride.route_points?.length ? ride.route_points : await rawPoints(c, ride));
  const m = metrics(points.filter(p => p.accuracy != null));
  const started = points[0] ? new Date(points[0].t) : null, ended = points.at(-1) ? new Date(points.at(-1)!.t) : null;
  const minmax = (key: "lat" | "lng", min: boolean) => points.length ? points.reduce((v, p) => min ? Math.min(v, p[key]) : Math.max(v, p[key]), min ? Infinity : -Infinity) : null;
  const line = points.length ? simplify(points) : ride.simplified_route ?? [];
  await c.query(`UPDATE rides SET social_eligible=$2,simplified_route=$3,started_at=$4,ended_at=$5,
    min_lat=$6,max_lat=$7,min_lng=$8,max_lng=$9,social_distance_mi=$10,social_duration_min=$11,
    leaderboard_revision=leaderboard_revision+1,route_points='[]'::jsonb,trace='[]'::jsonb WHERE id=$1`,
    [ride.id, m.eligible, JSON.stringify(line), started, ended, minmax("lat", true), minmax("lat", false), minmax("lng", true), minmax("lng", false), m.miles, m.seconds / 60]);
  await c.query("DELETE FROM ride_points WHERE ride_id=$1", [ride.id]);
  if (points.length && points.at(-1)!.t > Date.now() - RETENTION_MS) await c.query(`INSERT INTO ride_points(ride_id,n,ts,lat,lng,accuracy,speed,heading,break_before)
    SELECT $1,(ord-1)::integer,p.t,p.lat,p.lng,p.accuracy,p.speed,p.heading,COALESCE(p."breakBefore",false)
    FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS j(value,ord)
    CROSS JOIN LATERAL jsonb_to_record(j.value) AS p(t float8,lat float8,lng float8,accuracy float8,speed float8,heading float8,"breakBefore" boolean)`,
    [ride.id, JSON.stringify(points.filter(p => p.t >= Date.now() - RETENTION_MS))]);
  if (m.eligible && ended && +ended >= Date.now() - LATE_MS) await c.query(`INSERT INTO ride_social_jobs(ride_id) VALUES($1)
    ON CONFLICT(ride_id) DO UPDATE SET cursor='',due_at=now(),locked_until=NULL,generation=ride_social_jobs.generation+1`, [ride.id]);
  await queueLeaderboardEvent(c, ride.event_id);
  return { ...ride, simplified_route: line, route_points: [], social_eligible: m.eligible, started_at: started, ended_at: ended };
}
export async function invalidatePerson(c: Sql, id: string) {
  const affected = (await c.query(`SELECT DISTINCT g.id FROM ride_groups g JOIN ride_group_members m ON m.group_id=g.id WHERE m.user_id=$1`, [id])).rows.map(r => r.id);
  const affectedRides = affected.length ? (await c.query("SELECT ride_id FROM ride_group_members WHERE group_id=ANY($1::text[]) AND ride_id IS NOT NULL", [affected])).rows.map(r => r.ride_id) : [];
  await c.query(`DELETE FROM ride_encounters e USING rides r WHERE r.created_by_id=$1 AND (e.ride_a=r.id OR e.ride_b=r.id)`, [id]);
  await c.query(`DELETE FROM ride_group_members WHERE group_id=ANY($1::text[]) AND status='suggested'`, [affected]);
  await c.query("DELETE FROM ride_groups WHERE id=ANY($1::text[]) AND status<>'confirmed'", [affected]);
  await c.query(`DELETE FROM social_notifications WHERE kind='group' AND (owner_id=$1 OR actor_id=$1 OR target_id=ANY($2::text[]))`, [id, affected]);
  await c.query(`INSERT INTO ride_social_jobs(ride_id) SELECT id FROM rides
    WHERE (created_by_id=$1 OR id=ANY($2::text[])) AND social_eligible=true AND is_deleted=false AND ended_at>=now()-interval '48 hours'
    ON CONFLICT(ride_id) DO UPDATE SET cursor='',due_at=now(),locked_until=NULL,generation=ride_social_jobs.generation+1`, [id, affectedRides]);
}
export async function notify(c: Sql, owner: string, actor: string, kind: string, message: string, target: string, dedupe: string, parameters?: MessageParameters) {
  if (parameters) {
    const recipient = (await c.query("SELECT language,locale FROM redline_users WHERE id=$1", [owner])).rows[0];
    const language = resolveLanguage([recipient?.language === "auto" ? recipient.locale : recipient?.language ?? "en"]);
    message = translateFromCatalog(catalogs[language] ?? catalogs.en!, message, parameters);
  }
  await c.query(`INSERT INTO social_notifications(id,owner_id,actor_id,kind,message,target_id,dedupe_key)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(dedupe_key) DO NOTHING`,
    [randomUUID(), owner, actor, kind, message, target, dedupe]);
}
