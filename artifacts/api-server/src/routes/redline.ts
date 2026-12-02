import { Router, type Request, type Response, type NextFunction } from "express";
import { randomInt, randomUUID, createHash } from "node:crypto";
import { pool } from "@workspace/db";
import type { PoolClient } from "pg";
import { z } from "zod/v4";
import { models, entities, getModel, haversine, type Entity, type Row } from "../lib/redline-models";
import { entityAccessSql, rideAccessSql, mediaAccessSql, notBlockedSql, profileAccessSql } from "../lib/ride-access";
import { prepareMedia } from "../lib/ride-media";
import { readUsage, requireRideCredit, discardRecording, SHORT_RIDE_MESSAGE } from "../lib/ride-allowance";
import rewardedAdsRouter from "./rewarded-ads";
import { identity, type User } from "../lib/redline-identity";
import rideReminders from "./ride-reminders";
import appTourRouter from "./app-tour";
import accountPreferencesRouter from "./account-preferences";
import garageRouter from "./garage";
import { baselineCycles, cancelServiceAlerts } from "../lib/garage";
import { requireBikeAccess, prepareGarageAddition, unlockedBikeSql, lockedBikeIdentity } from "../lib/garage-access";
import { recordSuccessfulRide } from "../lib/ride-reminders/store";
import socialRouter from "./ride-social";
import { serializeEntity, indexRide, isBlocked, invalidatePerson, lockPeople } from "../lib/social/store";
import { queueRideNotification } from "../lib/social/ride-notifications";
import { validateAssociations, attachGroup } from "../lib/social/associations";
import { encounters } from "../lib/social/views";
import { runSocialJobs } from "../lib/social/worker";
import { metrics, validPoints } from "../lib/social/geometry";
import { deviceCleanupProof } from "../lib/social/device-proof";
import { validateEventWindow, validateFutureEvent } from "../lib/social/event-window";
import { validateEventArea } from "../lib/event-areas";
import nearbyEvents from "./nearby-events";
import leaderboard from "./leaderboard";
import rideOverlay from "./ride-overlay";
import rideSharePreview from "./ride-share-preview";
import { queueLeaderboardEvent } from "../lib/leaderboard/queue";
import billingRouter from "./billing";
import personalStatsRouter from "./personal-stats";
import communityModerationRouter from "./community-moderation";
import { requireSharedContent, sharedContent, screenSharedContent } from "../lib/community-screening";
import { canPublishOfficialEvents, requireOfficialPublisher, publicEventColumn, checkEventPublisherUpdate } from "../lib/official-events";

const router = Router();
// Privacy must be re-evaluated on every request, including media and former crew members.
router.use((_req, res, next) => {
  res.set({ "Cache-Control": "private, no-store, max-age=0", Vary: "Authorization, Cookie, Origin" });
  next();
});
router.use("/reminders", rideReminders);
router.use("/moderation", communityModerationRouter);
router.use("/billing", billingRouter);
router.use("/rewards", rewardedAdsRouter);
router.use("/app-tour", appTourRouter);
router.use("/preferences", accountPreferencesRouter);
router.use("/garage", garageRouter);
router.use("/stats", personalStatsRouter);
router.use("/social", socialRouter);
router.use(nearbyEvents);
router.use("/leaderboard", leaderboard);
router.use(rideOverlay);
router.use(rideSharePreview);
// Road discovery is a later phase. Retain its data without exposing it or starting provider work.
router.use("/discovery", (_req, res) => {
  res.status(404).json({ error: "Road discovery is not available in this phase." });
});
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const PRIVACY_CONFLICT = "This ride's privacy changed on another device. Refresh privacy, review the saved audience, then choose again.";
const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res)).catch(next); };

function friendCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "RDL-" + Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join("");
}
async function ensureRider(user: User, db: Pick<PoolClient, "query"> = pool) {
  const found = await db.query("SELECT * FROM riders WHERE created_by_id=$1", [user.id]);
  if (found.rows[0]) return found.rows[0];
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const inserted = await db.query(
        "INSERT INTO riders(id,created_by_id,display_name,handle,friend_code,experience) VALUES($1,$2,$3,$4,$5,'Everyday rider') ON CONFLICT(created_by_id) DO UPDATE SET created_by_id=EXCLUDED.created_by_id RETURNING *",
        [randomUUID(), user.id, "Rider", "rider" + createHash("sha256").update(user.id).digest("hex").slice(0, 8), friendCode()],
      );
      return inserted.rows[0];
    } catch (error: any) {
      if (error.code !== "23505" || attempt === 5) throw error;
    }
  }
}
function isAdmin(user: User) { return user.role === "admin"; }
function canWrite(entity: string, record: Row, user: User) {
  return isAdmin(user) || record.created_by_id === user.id || entity === "Friendship" && record.recipient_id === user.id;
}
async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await fn(client); await client.query("COMMIT"); return result; }
  catch (e) { await client.query("ROLLBACK"); throw e; }
  finally { client.release(); }
}
const jsonFields = new Set(["trace", "route_points"]);
async function lockActiveUser(client: PoolClient, id: string, exclusive = false) {
  if (!(await client.query(`SELECT id FROM redline_users WHERE id=$1 FOR ${exclusive ? "UPDATE" : "KEY SHARE"}`, [id])).rowCount)
    fail(401, "This account no longer exists.");
}
function sqlValue(key: string, value: unknown) { return jsonFields.has(key) ? JSON.stringify(value) : value; }
async function insert(client: PoolClient, table: string, input: Row, userId: string) {
  const values: Row = { ...input, id: randomUUID(), created_by_id: userId };
  const keys = Object.keys(values);
  const params = keys.map(k => sqlValue(k, values[k]));
  const result = await client.query(`INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(",")}) VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING *`, params);
  return result.rows[0];
}
function normalizeRead(row: Row) {
  delete row.idempotency_key;
  // pg's DATE parser can depend on the process timezone; expose calendar days as ISO dates.
  for (const key of ["ride_date", "event_date"]) {
    if (row[key] instanceof Date) row[key] = row[key].toISOString().slice(0, 10);
  }
  return row;
}
function parseFilter(req: Request): Row {
  const value = req.query.query;
  if (!value) return {};
  if (typeof value !== "string" || value.length > 30000) fail(400, "Invalid filter");
  try { return z.record(z.string(), z.unknown()).parse(JSON.parse(value as string)); }
  catch { return fail(400, "Invalid filter"); }
}
function filterSql(entity: Entity, filter: Row, user: User | null) {
  const allowed = new Set([...Object.keys(models[entity].schema.shape), "id", "created_by_id", "created_date", "updated_date"]);
  if (entity === "Ride") { allowed.add("counts_toward_limit"); allowed.add("is_deleted"); }
  const parts: string[] = [];
  const values: unknown[] = [];
  const bind = (v: unknown) => { values.push(v); return "$" + values.length; };
  allowed.delete("upload_id");
  for (const hidden of ["start_label", "end_label", "idempotency_key"]) allowed.delete(hidden);
  const access = entity === "Rider" && typeof filter.friend_code === "string"
    ? notBlockedSql(user, bind, "riders.created_by_id") : entityAccessSql(entity, user, bind);
  if (access) parts.push(access);
  for (const [key, v] of Object.entries(filter)) {
    if (!allowed.has(key) || jsonFields.has(key)) fail(400, "Unknown filter field");
    const column = entity === "Event" ? publicEventColumn(key) : `"${key}"`;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      for (const [op, item] of Object.entries(v)) {
        if (op === "$in" && Array.isArray(item) && item.length <= 500 && item.every(x => typeof x === "string" || typeof x === "number")) {
          parts.push(item.length ? `${column} IN (${item.map(bind).join(",")})` : "FALSE");
        } else if (op === "$gte" && (typeof item === "string" || typeof item === "number")) {
          parts.push(`${column} >= ${bind(item)}`);
        } else if (op === "$regex" && typeof item === "string" && item.length <= 500) {
          // Search strings are literal, not executable regular expressions.
          parts.push(`strpos(lower(${column}::text),lower(${bind(item)}))>0`);
        } else fail(400, "Unsupported filter operator");
      }
    } else if (v === null) parts.push(`${column} IS NULL`);
    else if (["string", "number", "boolean"].includes(typeof v)) parts.push(`${column}=${bind(v)}`);
    else fail(400, "Invalid filter value");
  }
  return { where: parts.length ? " WHERE " + parts.join(" AND ") : "", values, allowed };
}

router.get("/usage", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  res.json(await transaction(client => readUsage(client, user.id)));
}));
router.post("/start-eligibility", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  // A start check does not reserve a credit; abandon/discard must not spend one.
  // Saving rechecks under the same lock, so simultaneous recordings cannot overspend.
  res.json(await transaction(client => readUsage(client, user.id)));
}));
router.get("/data", asyncRoute(async (req, res) => {
  const user = await identity(req);
  if (user) {
    // App-open reset; this never rewrites or deletes ride history.
    const usage = await transaction(client => readUsage(client, user.id));
    Object.assign(user, { bonus_rides_this_month: usage.bonus, bonus_rides_last_reset_month: usage.month });
    await transaction(async client => { await lockActiveUser(client, user.id); await ensureRider(user, client); });
  }
  const entries = await Promise.all(entities.map(async entity => {
    const model = models[entity];
    const { where, values } = filterSql(entity, {}, user);
    const result = await pool.query(`SELECT * FROM "${model.table}"${where} ORDER BY created_date DESC LIMIT 1000`, values);
    return [entity, await Promise.all(result.rows.map(async row => normalizeRead(await serializeEntity(entity, row, user))))];
  }));
  res.json({ user, collections: Object.fromEntries(entries), ...(user ? { device_cleanup_proof: deviceCleanupProof(user.id) } : {}) });
}));

router.get("/entities/:entity", asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as Entity, model = getModel(entity);
  const user = await identity(req);
  const filter = filterSql(entity, parseFilter(req), user);
  const sort = typeof req.query.sort === "string" ? req.query.sort : "-created_date";
  const field = sort.replace(/^-/, "");
  if (!filter.allowed.has(field) || jsonFields.has(field)) fail(400, "Invalid sort");
  const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 20));
  const offset = req.query.cursor ? Number(req.query.cursor) : 0;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) fail(400, "Invalid cursor");
  const orderColumn = entity === "Event" ? publicEventColumn(field) : `"${field}"`;
  const result = await pool.query(`SELECT * FROM "${model.table}"${filter.where} ORDER BY ${orderColumn} ${sort.startsWith("-") ? "DESC" : "ASC"}, id ASC LIMIT $${filter.values.length + 1} OFFSET $${filter.values.length + 2}`, [...filter.values, limit + 1, offset]);
  const has_more = result.rows.length > limit;
  res.json({ items: await Promise.all(result.rows.slice(0, limit).map(async row => normalizeRead(await serializeEntity(entity, row, user)))), next_cursor: has_more ? String(offset + limit) : null, has_more });
}));

router.get("/entities/:entity/count", asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as Entity, model = getModel(entity);
  const user = await identity(req);
  const { where, values } = filterSql(entity, parseFilter(req), user);
  const result = await pool.query(`SELECT count(*)::int AS count FROM "${model.table}"${where}`, values);
  res.json(result.rows[0].count);
}));

router.post("/entities/:entity/aggregate", asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as Entity, model = getModel(entity);
  const user = await identity(req);
  const body = z.object({
    query: z.record(z.string(), z.unknown()).optional(),
    groupBy: z.string().optional(),
    sum: z.array(z.string()).max(20).optional(),
  }).parse(req.body);
  const { where, values, allowed } = filterSql(entity, body.query || {}, user);
  const numeric = new Set(["distance_mi", "duration_min", "avg_speed_mph", "max_speed_mph", "year", "engine_cc", "oil_change_mi", "tire_change_mi", "rating_sum", "rating_count", "stars"]);
  if (body.groupBy && (!allowed.has(body.groupBy) || jsonFields.has(body.groupBy) || body.groupBy === "friend_code")) fail(400, "Invalid group field");
  for (const field of body.sum || []) if (!allowed.has(field) || !numeric.has(field)) fail(400, "Invalid sum field");
  const sums = (body.sum || []).map(k => `COALESCE(sum("${k}"),0)::float8 AS "sum_${k}"`);
  const groupColumn = body.groupBy ? entity === "Event" ? publicEventColumn(body.groupBy) : `"${body.groupBy}"` : "";
  const group = body.groupBy ? `${groupColumn} AS "${body.groupBy}",` : "";
  const result = await pool.query(`SELECT ${group}count(*)::int AS count${sums.length ? "," + sums.join(",") : ""} FROM "${model.table}"${where}${groupColumn ? ` GROUP BY ${groupColumn}` : ""} LIMIT 1000`, values);
  res.json({ rows: result.rows });
}));

router.get("/entities/:entity/:id", asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as Entity, model = getModel(entity);
  const viewer = await identity(req);
  const { where, values } = filterSql(entity, entity === "Rider" ? {} : { id: String(req.params.id) }, viewer);
  // Existing profile links use both public Rider row IDs and user IDs. Apply
  // the same access predicate to either form; never bypass it for deep links.
  if (entity === "Rider") values.push(String(req.params.id));
  const lookup = entity === "Rider" ? `${where ? " AND" : " WHERE"} (id=$${values.length} OR created_by_id=$${values.length})` : "";
  const found = await pool.query(`SELECT * FROM "${model.table}"${where}${lookup}`, values);
  const record = found.rows[0];
  if (!record) fail(404, "Record not found");
  res.json(normalizeRead(await serializeEntity(entity, record, viewer, true)));
}));

router.post("/entities/:entity", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  const entity = String(req.params.entity) as Entity, model = getModel(entity);
  // Schema strips system fields. Ownership and names are never trusted from the client.
  const data: Row = model.schema.parse(req.body);
  if (entity === "Event" && data.is_official && !canPublishOfficialEvents(user))
    fail(403, "Official MotoTrack publishing is not available for this account.");
  let commentVisibility: string | undefined;
  if (entity === "RideComment") {
    const values: unknown[] = [data.ride_id];
    const access = rideAccessSql(user, value => { values.push(value); return "$" + values.length; });
    const parent = (await pool.query(`SELECT visibility FROM rides WHERE id=$1 AND ${access}`, values)).rows[0];
    if (!parent) fail(404, "Ride not found");
    commentVisibility = parent.visibility;
    data.community_private = parent.visibility === "private";
  }
  const retry = entity === "Ride" && data.idempotency_key
    ? (await pool.query("SELECT 1 FROM rides WHERE created_by_id=$1 AND idempotency_key=$2", [user.id, data.idempotency_key])).rowCount : 0;
  if (!retry) {
    if (entity === "Ride") {
      const review = await screenSharedContent(user.id, entity, data);
      if (review && review.state !== "approved") {
        // Never lose a recording or its GPS because sharing could not be cleared.
        data.visibility = "private"; data.community_review_id = review.id;
      }
    } else await requireSharedContent(user.id, entity, data);
  }
  const created = await transaction(async client => {
    await lockActiveUser(client, user.id, entity === "Ride" || entity === "Motorcycle");
    if (entity === "Motorcycle") await prepareGarageAddition(client, user.id, data);
    const rider = await ensureRider(user, client);
    let reactionOwner: string | undefined;
    if (entity === "Rider") fail(409, "Your rider profile already exists. Edit your profile instead.");
    if (entity === "Ride") {
      const usage = await readUsage(client, user.id);
      let stagedSampleCount: number | null = null;
      if (data.idempotency_key) {
        // Serialize retries even if the first successful HTTP response was lost.
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`recording:${user.id}:${data.idempotency_key}`]);
        const replay = await client.query("SELECT * FROM rides WHERE created_by_id=$1 AND idempotency_key=$2", [user.id, data.idempotency_key]);
        if (replay.rows[0]) {
          if (replay.rows[0].is_deleted) fail(409, "This recording was already deleted. Start a new ride.");
          return replay.rows[0];
        }
      }
      if (data.upload_id) {
        const upload = (await client.query("SELECT * FROM ride_uploads WHERE id=$1 AND owner_id=$2 FOR UPDATE", [data.upload_id, user.id])).rows[0];
        if (!upload || upload.recording_key !== data.idempotency_key) fail(404, "Recording upload not found.");
        const rows = (await client.query("SELECT body FROM ride_upload_points WHERE upload_id=$1 ORDER BY n", [upload.id])).rows;
        if (rows.length !== upload.point_count) fail(409, "The GPS upload is incomplete. Retry syncing this ride.");
        data.route_points = rows.map(r => r.body);
        stagedSampleCount = metrics(validPoints(data.route_points)).sampleCount;
      }
      delete data.upload_id;
      const distance = data.distance_mi ?? 0;
      if (discardRecording(distance, (data.duration_min ?? 0) * 60, stagedSampleCount ?? data.route_points?.length ?? 0)) {
        await client.query("DELETE FROM ride_uploads WHERE owner_id=$1 AND recording_key=$2", [user.id, data.idempotency_key ?? ""]);
        return { discarded: true, message: SHORT_RIDE_MESSAGE };
      }
      data.counts_toward_limit = distance >= 0.5;
      if (data.counts_toward_limit) requireRideCredit(usage);
      data.is_deleted = false;
      // Align the saved instant with the quota snapshot even across UTC midnight.
      data.created_date = new Date(usage.server_time);
      data.visibility ??= "crew";
      data.rider_name = rider.display_name;
      data.rider_avatar = rider.avatar_url || "";
      if (data.motorcycle_id) {
        await requireBikeAccess(client, user.id, data.motorcycle_id);
        const bike = (await client.query("SELECT * FROM motorcycles WHERE id=$1 AND created_by_id=$2", [data.motorcycle_id, user.id])).rows[0];
        if (!bike) fail(400, "Motorcycle not found in your garage.");
        data.motorcycle_label = `${bike.nickname} · ${bike.make} ${bike.model}`;
      }
      if (data.road_id) {
        const road = (await client.query("SELECT * FROM roads WHERE id=$1", [data.road_id])).rows[0];
        if (!road) fail(400, "Road not found");
        data.road_name = road.name;
      }
    }
    if (entity === "Road") {
      data.rating_count = 0; data.rating_sum = 0; data.added_by_name = rider.display_name;
      if (!data.trace?.length) {
        const seed = [...data.name].reduce((sum, c) => sum + c.charCodeAt(0), 0);
        data.trace = Array.from({ length: 26 }, (_, i) => ({ x: i / 25, y: Math.max(.1, Math.min(.9, .5 + Math.sin((i + seed) / 3.1) * .16 + Math.sin((i + seed) / 1.7) * .08)) }));
      }
    }
    if (entity === "Friendship") {
      data.requester_id = user.id; data.requester_name = rider.display_name; data.requester_avatar = rider.avatar_url || ""; data.status = "pending";
      if (data.recipient_id === user.id) fail(400, "That's your own code — share it with a friend instead.");
      const recipient = (await client.query("SELECT * FROM riders WHERE created_by_id=$1", [data.recipient_id])).rows[0];
      if (!recipient) fail(404, "No rider found for that code.");
      if (await isBlocked(client, user.id, data.recipient_id)) fail(404, "Rider not found.");
      data.recipient_name = recipient.display_name;
      // Serialize both directions of a pair to prevent concurrent duplicate requests.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [[user.id, data.recipient_id].sort().join(":")]);
      const edge = await client.query("SELECT id FROM friendships WHERE (requester_id=$1 AND recipient_id=$2) OR (requester_id=$2 AND recipient_id=$1)", [user.id, data.recipient_id]);
      if (edge.rows.length) fail(409, "You two are already connected.");
    }
    if (entity === "Motorcycle" && data.is_primary) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["garage:" + user.id]);
      await client.query("UPDATE motorcycles SET is_primary=false, updated_date=now() WHERE created_by_id=$1", [user.id]);
    }
    if (entity === "RideKudos" || entity === "RideComment") {
      const parent = (await client.query("SELECT created_by_id FROM rides WHERE id=$1", [data.ride_id])).rows[0];
      if (!parent) fail(404, "Ride not found");
      await lockPeople(client, [user.id, parent.created_by_id]);
      const values: unknown[] = [data.ride_id];
      const access = rideAccessSql(user, v => { values.push(v); return "$" + values.length; });
      const exists = await client.query(`SELECT id,visibility FROM rides WHERE id=$1 AND ${access} FOR SHARE`, values);
      if (!exists.rows.length) fail(404, "Ride not found");
      if (entity === "RideComment" && exists.rows[0].visibility !== commentVisibility)
        fail(409, "This content changed while it was being screened. Refresh before saving.");
      reactionOwner = parent.created_by_id;
      if (entity === "RideKudos") data.giver_name = rider.display_name;
      else { data.author_name = rider.display_name; data.author_avatar = rider.avatar_url || ""; }
    }
    if (entity === "RoadRating") {
      const road = await client.query("UPDATE roads SET rating_sum=rating_sum+$1,rating_count=rating_count+1,updated_date=now() WHERE id=$2 RETURNING id", [data.stars, data.road_id]);
      if (!road.rows.length) fail(404, "Road not found");
      data.rider_name = rider.display_name;
    }
    if (entity === "Event") {
      if (data.is_official) await requireOfficialPublisher(client, user.id);
      data.organizer_id = user.id; data.organizer_name = data.is_official ? "MotoTrack" : rider.display_name; data.invite_code = randomUUID();
      validateEventWindow(data);
      validateFutureEvent(data);
      validateEventArea(data, {}, true);
    }
    if (entity === "EventRsvp") {
      const event = await client.query("SELECT id FROM events WHERE id=$1", [data.event_id]);
      if (!event.rows.length) fail(404, "Event not found");
      const parent = (await client.query("SELECT created_by_id FROM events WHERE id=$1", [data.event_id])).rows[0];
      if (await isBlocked(client, user.id, parent.created_by_id)) fail(404, "Event not found.");
      data.rider_name = rider.display_name; data.rider_avatar = rider.avatar_url || "";
    }
    await prepareMedia(client, data, user.id);
    if (entity === "Ride") await validateAssociations(client, data, user.id);
    let record = await insert(client, model.table, data, user.id);
    if (reactionOwner) await queueRideNotification(client, entity, record, reactionOwner, rider);
    if (entity === "Ride") {
      record = await indexRide(client, record);
      await attachGroup(client, record, user.id);
      await recordSuccessfulRide(client, user.id);
      await client.query("DELETE FROM ride_uploads WHERE owner_id=$1 AND recording_key=$2", [user.id, data.idempotency_key ?? ""]);
    }
    if (entity === "EventRsvp") await queueLeaderboardEvent(client, record.event_id);
    return record;
  });
  const response = entity === "Motorcycle"
    ? (await pool.query(`SELECT ${unlockedBikeSql()} AS unlocked FROM motorcycles WHERE id=$1`, [created.id])).rows[0]?.unlocked
      ? { ...created, locked: false } : lockedBikeIdentity(created)
    : await serializeEntity(entity, created, user);
  res.status(created.discarded ? 200 : 201).json(normalizeRead(response));
  if (["Ride", "RideKudos", "RideComment"].includes(entity) && process.env.NODE_ENV !== "test") void runSocialJobs().catch(() => {});
}));

router.patch("/entities/:entity/:id", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  const entity = String(req.params.entity) as Entity, model = getModel(entity);
  let data: Row = model.schema.partial().parse(req.body);
  const before = (await pool.query(`SELECT * FROM "${model.table}" WHERE id=$1`, [req.params.id])).rows[0];
  if (!before) fail(404, "Record not found");
  if (!canWrite(entity, before, user)) fail(403, "You can only edit your own records.");
  let expectedVisibilityRevision: string | undefined;
  if (entity === "Event") checkEventPublisherUpdate(before, data, user);
  if (entity === "Ride") {
    if (before.is_deleted) fail(404, "Record not found");
    expectedVisibilityRevision = before.visibility_revision;
    if (data.visibility !== undefined) {
      if (req.body.expected_visibility_revision === undefined)
        fail(428, "Refresh privacy to load the saved audience before changing it.");
      const revision = z.uuid().safeParse(req.body.expected_visibility_revision);
      if (revision.success) expectedVisibilityRevision = revision.data.toLowerCase();
      else fail(400, "Invalid privacy revision. Refresh privacy before trying again.");
      // Reject already-stale edits before invoking screening or other work.
      if (expectedVisibilityRevision !== before.visibility_revision) fail(409, PRIVACY_CONFLICT);
    }
  }
  let commentVisibility: string | undefined;
  if (entity === "RideComment") {
    // Parent and author identity are immutable, including during preflight.
    // An ignored relationship-only PATCH must not publish a private comment.
    data = data.body === undefined ? {} : { body: data.body };
    if (data.body === undefined) {
      res.json(normalizeRead(await serializeEntity(entity, before, user)));
      return;
    }
    const values: unknown[] = [before.ride_id];
    const access = rideAccessSql(user, value => { values.push(value); return "$" + values.length; });
    const parent = (await pool.query(`SELECT visibility FROM rides WHERE id=$1 AND ${access}`, values)).rows[0];
    if (!parent) fail(404, "Ride not found");
    commentVisibility = parent.visibility;
    // Editing a retained private comment is not a new sharing action.
    data.community_private = before.community_private === true || parent.visibility === "private";
  }
  if (entity === "Ride") {
    const review = await screenSharedContent(before.created_by_id, entity, { ...before, ...data });
    if (review && review.state !== "approved") {
      data.visibility = "private"; data.community_review_id = review.id;
    } else if (review) data.community_review_id = null;
  } else if (entity !== "Motorcycle" || JSON.stringify(sharedContent(entity, before)) !== JSON.stringify(sharedContent(entity, { ...before, ...data })))
    await requireSharedContent(before.created_by_id, entity, { ...before, ...data });
  const screenedContent = sharedContent(entity, { ...before, ...data });
  const screenedVisibility = entity === "Ride" ? (data.visibility ?? before.visibility) : undefined;
  const updated = await transaction(async client => {
    await lockActiveUser(client, user.id, entity === "Ride" || entity === "Motorcycle");
    // Lock the owner's garage before any row lock, consistent with create.
    if (entity === "Motorcycle" && data.is_primary) await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["garage:" + user.id]);
    if (entity === "RideComment") {
      // Match publication's parent-before-comments lock order. Hold this
      // audience stable through the write, without holding locks during AI I/O.
      const values: unknown[] = [before.ride_id];
      const access = rideAccessSql(user, value => { values.push(value); return "$" + values.length; });
      const parent = (await client.query(`SELECT visibility FROM rides WHERE id=$1 AND ${access} FOR SHARE`, values)).rows[0];
      if (!parent) fail(404, "Ride not found");
      if (parent.visibility !== commentVisibility)
        fail(409, "This content changed while it was being screened. Refresh before saving.");
    }
    let usage: Awaited<ReturnType<typeof readUsage>> | undefined;
    if (entity === "Ride") {
      const owner = (await client.query("SELECT created_by_id FROM rides WHERE id=$1", [req.params.id])).rows[0];
      if (!owner) fail(404, "Record not found");
      if (!canWrite(entity, owner, user)) fail(403, "You can only edit your own records.");
      usage = await readUsage(client, owner.created_by_id);
    }
    const record = (await client.query(`SELECT * FROM "${model.table}" WHERE id=$1 FOR UPDATE`, [req.params.id])).rows[0];
    if (!record || entity === "Ride" && record.is_deleted) fail(404, "Record not found");
    if (!canWrite(entity, record, user)) fail(403, "You can only edit your own records.");
    // Recheck under the same owner/ride locks as the write. Also covers an
    // implicit moderation-driven change to Private during a metadata edit.
    if (entity === "Ride" && record.visibility_revision !== expectedVisibilityRevision)
      fail(409, PRIVACY_CONFLICT);
    if (record && (entity === "Ride" && (data.visibility ?? record.visibility) !== screenedVisibility ||
      entity === "RideComment" && (record.ride_id !== before.ride_id || record.community_private !== before.community_private)))
      fail(409, "This content changed while it was being screened. Refresh before saving.");
    if (entity === "Ride" && record?.visibility === "private" && data.visibility && data.visibility !== "private")
      await client.query("UPDATE ride_comments SET community_private=true WHERE ride_id=$1 AND community_private IS NULL", [record.id]);
    if (record && JSON.stringify(sharedContent(entity, { ...record, ...data })) !== JSON.stringify(screenedContent))
      fail(409, "This content changed while it was being screened. Refresh before saving.");
    if (entity === "Motorcycle") {
      const access = await requireBikeAccess(client, record.created_by_id, record.id);
      // Unsetting the free primary cannot be used to rotate through locked bikes.
      if (record.is_primary && data.is_primary === false && !access.is_pro)
        fail(403, "Restore Pro to change which motorcycle is primary.");
    }
    if (entity === "Ride" && data.motorcycle_id && data.motorcycle_id !== record.motorcycle_id)
      await requireBikeAccess(client, record.created_by_id, data.motorcycle_id);
    if (entity === "Event") {
      checkEventPublisherUpdate(record, data, user);
      if (record.is_official) {
        await requireOfficialPublisher(client, user.id);
        data.organizer_name = "MotoTrack"; data.organizer_id = record.created_by_id;
      }
      validateEventWindow(data, record); validateFutureEvent(data, record); validateEventArea(data, record);
    }
    if (entity === "Friendship") {
      // Only the recipient can accept, and neither side may rewrite the relationship.
      if (user.id !== record.recipient_id && !isAdmin(user)) fail(403, "Only the recipient can accept a crew request.");
      if (data.status !== "accepted") fail(400, "Invalid crew request update");
      data = { status: "accepted" };
    }
    if (entity === "Rider") delete data.friend_code;
    if (entity === "Motorcycle") baselineCycles(data, record);
    if (entity === "Ride") {
      delete data.idempotency_key;
      delete data.upload_id;
      await validateAssociations(client, data, record.created_by_id);
      if (data.distance_mi !== undefined) {
        const qualifies = data.distance_mi >= 0.5;
        const alreadyCounted = record.counts_toward_limit && (record.distance_mi ?? 0) >= 0.5;
        // Historical edits cannot spend a current-month slot.
        const inMonth = new Date(record.created_date).toISOString().slice(0, 7) === usage!.month;
        if (qualifies && !alreadyCounted && inMonth) requireRideCredit(usage!);
        data.counts_toward_limit = qualifies;
      }
    }
    if (entity === "Road") { delete data.rating_sum; delete data.rating_count; }
    if (entity === "RideKudos" || entity === "EventRsvp" || entity === "RoadRating") fail(400, "Remove this response and add a new one instead.");
    await prepareMedia(client, data, user.id, record);
    if (entity === "Ride" && data.visibility !== undefined && data.visibility !== record.visibility)
      data.visibility_revision = randomUUID();
    if (entity === "Motorcycle" && data.is_primary) await client.query("UPDATE motorcycles SET is_primary=false,updated_date=now() WHERE created_by_id=$1 AND id<>$2", [record.created_by_id, record.id]);
    const keys = Object.keys(data);
    if (!keys.length) return record;
    const result = await client.query(`UPDATE "${model.table}" SET ${keys.map((k, i) => `"${k}"=$${i + 1}`).join(",")}, updated_date=now() WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map(k => sqlValue(k, data[k])), req.params.id]);
    let row = result.rows[0];
    if (entity === "Ride") {
      await client.query("DELETE FROM ride_encounters WHERE ride_a=$1 OR ride_b=$1", [row.id]);
      if (data.route_points !== undefined || data.visibility !== undefined && data.visibility !== record.visibility)
        await invalidatePerson(client, record.created_by_id);
      if (data.group_id !== undefined && data.group_id !== record.group_id)
        await client.query("DELETE FROM ride_group_members WHERE group_id=$1 AND user_id=$2 AND ride_id=$3", [record.group_id, record.created_by_id, record.id]);
      if (data.route_points !== undefined) row = await indexRide(client, row);
      else await client.query(`INSERT INTO ride_social_jobs(ride_id) SELECT id FROM rides WHERE id=$1 AND social_eligible=true AND ended_at>now()-interval '48 hours'
        ON CONFLICT(ride_id) DO UPDATE SET cursor='',due_at=now(),locked_until=NULL,generation=ride_social_jobs.generation+1`, [row.id]);
      await attachGroup(client, row, record.created_by_id);
      await queueLeaderboardEvent(client, record.event_id);
      if (row.event_id !== record.event_id) await queueLeaderboardEvent(client, row.event_id);
    }
    if (entity === "Event" || entity === "EventRsvp") await queueLeaderboardEvent(client, entity === "Event" ? row.id : row.event_id);
    return row;
  });
  res.json(normalizeRead(await serializeEntity(entity, updated, user)));
}));

router.delete("/entities/:entity/:id", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  const entity = String(req.params.entity), model = getModel(entity);
  await transaction(async client => {
    await lockActiveUser(client, user.id, entity === "Ride" || entity === "Motorcycle");
    if (entity === "Ride") {
      const owner = (await client.query("SELECT created_by_id FROM rides WHERE id=$1", [req.params.id])).rows[0];
      if (!owner) fail(404, "Record not found");
      if (!canWrite(entity, owner, user)) fail(403, "You can only delete your own records.");
      await readUsage(client, owner.created_by_id);
    }
    const record = (await client.query(`SELECT * FROM "${model.table}" WHERE id=$1 FOR UPDATE`, [req.params.id])).rows[0];
    if (!record) fail(404, "Record not found");
    if (!canWrite(entity, record, user)) fail(403, "You can only delete your own records.");
    if (entity === "Motorcycle") await cancelServiceAlerts(client, record.created_by_id, record.id);
    if (entity === "Ride") {
      await client.query("UPDATE rides SET is_deleted=true,updated_date=clock_timestamp() WHERE id=$1", [req.params.id]);
      await client.query("DELETE FROM ride_points WHERE ride_id=$1", [record.id]);
      await client.query("DELETE FROM ride_encounters WHERE ride_a=$1 OR ride_b=$1", [record.id]);
      await client.query("DELETE FROM ride_group_members WHERE ride_id=$1", [record.id]);
      await client.query("DELETE FROM ride_social_jobs WHERE ride_id=$1", [record.id]);
      return;
    }
    if (entity === "RoadRating") await client.query("UPDATE roads SET rating_sum=greatest(0,rating_sum-$1),rating_count=greatest(0,rating_count-1),updated_date=now() WHERE id=$2", [record.stars, record.road_id]);
    if (entity === "RideKudos" || entity === "RideComment") {
      const key = entity === "RideKudos" ? `ride-cheer:${record.ride_id}:${record.created_by_id}` : `ride-comment:${record.id}`;
      // Keep the dedupe marker: toggling a cheer must not repeatedly notify the owner.
      await client.query("UPDATE social_notifications SET push_state='cancelled' WHERE dedupe_key=$1", [key]);
    }
    // Keep the exported app's soft-reference deletion semantics.
    await client.query(`DELETE FROM "${model.table}" WHERE id=$1`, [req.params.id]);
  });
  res.status(204).end();
}));

router.get("/crossed/:id", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  res.json(await encounters(pool, String(req.params.id), user.id));
}));

router.get("/conditions", asyncRoute(async (req, res) => {
  const coords = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }).parse(req.query);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,precipitation,weather_code,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph`;
  try {
    const upstream = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!upstream.ok) throw new Error("Weather service unavailable");
    const current = ((await upstream.json()) as Row).current || {};
    const tempF = Math.round(current.temperature_2m ?? 0), precipitation = current.precipitation ?? 0, code = current.weather_code ?? 0;
    const sky = code === 0 ? "Clear" : code <= 2 ? "Partly cloudy" : code === 3 ? "Overcast" : code >= 45 && code <= 48 ? "Fog" : code >= 51 && code <= 67 ? "Rain" : code >= 71 && code <= 77 ? "Snow" : code >= 80 && code <= 82 ? "Showers" : code >= 95 ? "Storm" : "Mixed";
    const grip = precipitation > 0 || /Rain|Showers|Storm|Snow/.test(sky) ? "Low — wet roads" : tempF < 45 ? "Reduced — cold tires" : tempF > 95 ? "Reduced — heat" : "High — dry";
    res.json({ tempF, tempC: Math.round((tempF - 32) * 5 / 9), precipitation, windMph: Math.round(current.wind_speed_10m ?? 0), sky, grip });
  } catch { res.status(503).json({ error: "Weather service unavailable" }); }
}));

router.post("/upload", asyncRoute(async (req, res) => {
  const user = (await identity(req, true))!;
  const data = z.object({ base64: z.string().min(1).max(12_000_000).regex(/^[A-Za-z0-9+/\r\n]*={0,2}$/), mime: z.enum(["image/jpeg", "image/png", "image/webp"]) }).parse(req.body);
  const bytes = Buffer.from(data.base64, "base64");
  if (bytes.length > 8 * 1024 * 1024) fail(400, "Choose an image smaller than 8 MB.");
  const valid = data.mime === "image/jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : data.mime === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (!valid) fail(400, "This file isn't a supported image.");
  const id = randomUUID();
  await transaction(async client => {
    await lockActiveUser(client, user.id);
    await client.query("INSERT INTO redline_media(id,created_by_id,mime,base64) VALUES($1,$2,$3,$4)", [id, user.id, data.mime, bytes.toString("base64")]);
  });
  // Stable URLs remain audience-protected; uploads are owner-only until attached.
  res.status(201).json({ file_url: `/api/redline/media/${id}` });
}));
router.get("/media/:id", asyncRoute(async (req, res) => {
  const values: unknown[] = [String(req.params.id)];
  const access = mediaAccessSql(await identity(req), v => { values.push(v); return "$" + values.length; });
  const media = (await pool.query(`SELECT m.mime,m.base64 FROM redline_media m WHERE m.id=$1 AND ${access}`, values)).rows[0];
  if (!media) fail(404, "Photo not found");
  res.set({ "Content-Type": media.mime, "X-Content-Type-Options": "nosniff" });
  res.send(Buffer.from(media.base64, "base64"));
}));

router.use((error: any, req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) { res.status(400).json({ error: error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ") }); return; }
  if (error.code === "23505") { res.status(409).json({ error: "You've already added this." }); return; }
  req.log.error({ err: error }, "Redline request failed");
  res.status(error.status || 500).json({
    error: error.status ? error.message : "Something went wrong. Please try again.",
    ...(error.code === "RIDE_LIMIT_REACHED" ? { code: error.code, usage: error.usage } : {}),
    ...(error.code === "ACCOUNT_DELETED" ? { code: error.code } : {}),
  });
});
export default router;
