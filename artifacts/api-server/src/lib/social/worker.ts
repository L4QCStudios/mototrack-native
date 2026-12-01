import { randomUUID } from "node:crypto";
import { clerkClient } from "@clerk/express";
import { pool } from "@workspace/db";
import { logger } from "../logger";
import { expoTransport } from "../ride-reminders/dispatcher";
import { silentPushOptions } from "../ride-reminders/push-policy";
import { inTransaction, lockPeople, privacy, isBlocked, zones, rawPoints, indexRide, notify, rider } from "./store";
import { compareRides, safeMatchingPoints, LATE_MS, RETENTION_MS } from "./geometry";
import { coarsePlace } from "./places";
import { canReadRide, purgeExpiredRaw } from "./store";
import { groupView } from "./views";
import type { Row } from "../redline-models";
import { processLeaderboardJobs } from "../leaderboard/proofs";
import { liveRideNotificationSql, socialNotificationRoute } from "./ride-notifications";

export async function matchSavedPair(a: Row, b: Row) {
  await inTransaction(async c => {
    await lockPeople(c, [a.created_by_id, b.created_by_id]);
    const current = (await c.query("SELECT * FROM rides WHERE id=ANY($1::text[]) AND social_eligible=true AND is_deleted=false", [[a.id, b.id]])).rows;
    if (current.length !== 2 || await isBlocked(c, a.created_by_id, b.created_by_id)) return;
    const pa = await privacy(c, a.created_by_id), pb = await privacy(c, b.created_by_id);
    if (!pa.is_adult || !pb.is_adult) return;
    const aSeesB = await canReadRide(c, a.created_by_id, b.id), bSeesA = await canReadRide(c, b.created_by_id, a.id);
    const allowGroup = aSeesB && bSeesA && pa.group_tagging && pb.group_tagging;
    const allowPass = aSeesB && pb.passed_discovery || bSeesA && pa.passed_discovery;
    if (!allowGroup && !allowPass) return;
    const cleanA = safeMatchingPoints(await rawPoints(c, a), await zones(c, a.created_by_id));
    const cleanB = safeMatchingPoints(await rawPoints(c, b), await zones(c, b.created_by_id));
    const match = compareRides(cleanA, cleanB);
    const [ra, rb] = [a.id, b.id].sort();
    if (match.encounter && allowPass) {
      await c.query(`INSERT INTO ride_encounters(ride_a,ride_b,occurred_at,coarse_place) VALUES($1,$2,$3,$4)
        ON CONFLICT(ride_a,ride_b) DO UPDATE SET occurred_at=EXCLUDED.occurred_at,coarse_place=EXCLUDED.coarse_place,created_at=now()`,
        [ra, rb, new Date(match.encounter.t), coarsePlace(match.encounter)]);
    }
    if (!match.group || !allowGroup) return;
    const key = ra + ":" + rb;
    // Reuse an overlapping detected group so a pack gets one shared record.
    let group = (await c.query(`SELECT g.* FROM ride_groups g WHERE g.source='detected' AND g.expires_at>now()
      AND (g.pair_key=$1 OR EXISTS(SELECT 1 FROM ride_group_members m WHERE m.group_id=g.id AND m.ride_id=ANY($2::text[]) AND m.status<>'declined'))
      ORDER BY g.created_at LIMIT 1 FOR UPDATE`, [key, [a.id, b.id]])).rows[0];
    if (!group) {
      group = (await c.query(`INSERT INTO ride_groups(id,host_id,name,source,pair_key,status,expires_at)
        VALUES($1,$2,'Group ride','detected',$3,'suggested',now()+interval '7 days')
        ON CONFLICT(pair_key) DO UPDATE SET pair_key=EXCLUDED.pair_key RETURNING *`, [randomUUID(), a.created_by_id, key])).rows[0];
    }
    for (const ride of [a, b]) {
      // A decline is durable: repeated syncs must not opt the rider back in.
      await c.query(`INSERT INTO ride_group_members(group_id,user_id,ride_id,status) VALUES($1,$2,$3,'suggested')
        ON CONFLICT(group_id,user_id) DO NOTHING`, [group.id, ride.created_by_id, ride.id]);
    }
    const nameA = await rider(c, a.created_by_id), nameB = await rider(c, b.created_by_id);
    for (const [own, other, handle] of [[a.created_by_id, b.created_by_id, nameB.handle], [b.created_by_id, a.created_by_id, nameA.handle]]) {
      const member = (await c.query("SELECT status FROM ride_group_members WHERE group_id=$1 AND user_id=$2", [group.id, own])).rows[0];
      if (member?.status === "suggested") await notify(c, own!, other!, "group", "Looks like you rode with @{handle}. Confirm?", group.id, `group:${group.id}:${own}`, { handle });
    }
  });
}
async function oneJob() {
  const job = (await pool.query(`UPDATE ride_social_jobs SET locked_until=now()+interval '2 minutes',attempts=attempts+1
    WHERE ride_id=(SELECT ride_id FROM ride_social_jobs WHERE due_at<=now() AND (locked_until IS NULL OR locked_until<now())
      ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`)).rows[0];
  if (!job) return false;
  try {
    const ride = (await pool.query("SELECT * FROM rides WHERE id=$1 AND is_deleted=false AND social_eligible=true", [job.ride_id])).rows[0];
    if (!ride || !ride.ended_at || +new Date(ride.ended_at) < Date.now() - LATE_MS || !(await privacy(pool, ride.created_by_id)).is_adult) {
      await pool.query("DELETE FROM ride_social_jobs WHERE ride_id=$1 AND generation=$2", [job.ride_id, job.generation]); return true;
    }
    const latMargin = 25000 / 111195;
    const projectedMargin = 25000 / (111195 * Math.max(.01, Math.cos(Math.max(Math.abs(ride.max_lat), Math.abs(ride.min_lat)) * Math.PI / 180)));
    const lngMargin = Math.abs(ride.max_lat) > 80 || ride.max_lng + projectedMargin >= 180 || ride.min_lng - projectedMargin <= -180 ? 360 : projectedMargin;
    const candidates = (await pool.query(`SELECT * FROM rides WHERE id<>$1 AND id>$2 AND created_by_id<>$3
      AND social_eligible=true AND is_deleted=false AND started_at<=$4 AND ended_at>=$5
      AND min_lat<=$6 AND max_lat>=$7 AND min_lng<=$8 AND max_lng>=$9 ORDER BY id LIMIT 13`,
      [ride.id, job.cursor, ride.created_by_id, ride.ended_at, ride.started_at, ride.max_lat + latMargin,
        ride.min_lat - latMargin, ride.max_lng + lngMargin, ride.min_lng - lngMargin])).rows;
    for (const candidate of candidates.slice(0, 12)) await matchSavedPair(ride, candidate);
    if (candidates.length > 12) await pool.query("UPDATE ride_social_jobs SET cursor=$2,locked_until=NULL,due_at=now() WHERE ride_id=$1 AND generation=$3", [ride.id, candidates[11].id, job.generation]);
    else await pool.query("DELETE FROM ride_social_jobs WHERE ride_id=$1 AND generation=$2", [ride.id, job.generation]);
    return true;
  } catch (error) {
    await pool.query("UPDATE ride_social_jobs SET locked_until=NULL,due_at=now()+interval '1 minute' WHERE ride_id=$1 AND generation=$2", [job.ride_id, job.generation]);
    throw error;
  }
}
let lastMaintenance = 0, working = false;
async function maintenance() {
  // Backfill is bounded and resumable; it does not touch billing fields.
  const legacy = (await pool.query("SELECT * FROM rides WHERE jsonb_array_length(route_points)>0 ORDER BY created_date LIMIT 40")).rows;
  for (const row of legacy) await inTransaction(async c => {
    const locked = (await c.query("SELECT * FROM rides WHERE id=$1 FOR UPDATE", [row.id])).rows[0];
    if (locked?.route_points?.length) await indexRide(c, locked);
  });
  await purgeExpiredRaw(pool);
  await pool.query("DELETE FROM ride_uploads WHERE ended_at<now()-interval '90 days' OR created_at<now()-interval '7 days'");
  await pool.query(`DELETE FROM ride_group_members m USING ride_groups g WHERE m.group_id=g.id AND m.status='suggested' AND g.expires_at<=now()`);
  await pool.query("DELETE FROM ride_groups WHERE status<>'confirmed' AND expires_at<=now()");
  await pool.query(`DELETE FROM social_notifications n WHERE kind='group' AND NOT EXISTS(
    SELECT 1 FROM ride_group_members m JOIN ride_groups g ON g.id=m.group_id WHERE m.group_id=n.target_id AND m.user_id=n.owner_id AND m.status='suggested' AND g.expires_at>now())`);
  return legacy.length === 40;
}
async function deleteAuthAccounts() {
  // Runs every worker cycle, not just hourly. Old sessions are already tombstoned.
  for (const row of (await pool.query("SELECT user_hash,pending_auth_id FROM deleted_accounts WHERE pending_auth_id IS NOT NULL LIMIT 10")).rows) {
    try {
      await clerkClient.users.deleteUser(row.pending_auth_id);
      await pool.query("UPDATE deleted_accounts SET pending_auth_id=NULL WHERE user_hash=$1", [row.user_hash]);
    } catch (e: any) {
      if (e.status === 404) await pool.query("UPDATE deleted_accounts SET pending_auth_id=NULL WHERE user_hash=$1", [row.user_hash]);
      else logger.warn({ code: "AUTH_DELETION_PENDING" }, "Authentication deletion awaits retry");
    }
  }
}
async function deliverNotifications() {
  const rows = (await pool.query("SELECT * FROM social_notifications WHERE push_state='pending' ORDER BY created_at LIMIT 20")).rows;
  for (const row of rows) {
    const claimed = await pool.query("UPDATE social_notifications SET push_state='dispatching' WHERE id=$1 AND push_state='pending' RETURNING id", [row.id]);
    if (!claimed.rowCount) continue;
    // Serialize consent/deletion/block changes with submission. The claim above is
    // already durable: rollback or process death must NEVER turn it into a retry.
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await lockPeople(c, [row.owner_id, row.actor_id]);
      const live = (await c.query(`SELECT 1 FROM social_notifications n WHERE n.id=$1 AND n.push_state='dispatching' AND ${liveRideNotificationSql}`, [row.id])).rowCount;
      const group = row.kind === "group" ? await groupView(c, row.target_id, { id: row.owner_id }) : null;
      if (!live || await isBlocked(c, row.owner_id, row.actor_id) || row.kind === "group" && group?.my_status !== "suggested") {
        await c.query("UPDATE social_notifications SET push_state='cancelled' WHERE id=$1", [row.id]);
      } else {
        const targets = (await c.query("SELECT DISTINCT token,platform,notification_channel FROM ride_reminder_installations WHERE owner_id=$1 AND token IS NOT NULL", [row.owner_id])).rows;
        let uncertain = false;
        for (const target of targets) {
          try {
            const ticket = await expoTransport.send({ to: target.token, title: "MotoTrack", body: row.message, ...silentPushOptions(target),
              expiration: Math.floor(Date.now() / 1000) + 3600, collapseId: row.id,
              data: { kind: row.kind, owner_id: row.owner_id, route: socialNotificationRoute(row.kind, row.kind === "follow" ? row.actor_id : row.target_id) } });
            if (ticket.status !== "ok") uncertain = true;
          } catch { uncertain = true; }
        }
        await c.query("UPDATE social_notifications SET push_state=$2 WHERE id=$1", [row.id, uncertain ? "uncertain" : "sent"]);
      }
      await c.query("COMMIT");
    } catch {
      await c.query("ROLLBACK");
      await pool.query("UPDATE social_notifications SET push_state='uncertain' WHERE id=$1", [row.id]);
      logger.warn({ code: "SOCIAL_PUSH_UNCERTAIN" }, "Push submission will not be blindly retried");
    } finally { c.release(); }
  }
}
export async function runSocialJobs(options: { forceMaintenance?: boolean } = {}) {
  if (working) return { busy: true, processed: 0 };
  working = true; let processed = 0;
  try {
    await processLeaderboardJobs();
    if (options.forceMaintenance || Date.now() - lastMaintenance > 3600_000) lastMaintenance = await maintenance() ? 0 : Date.now();
    for (let i = 0; i < 4; i++) { if (!await oneJob()) break; processed++; }
    await deliverNotifications();
    await deleteAuthAccounts();
    return { busy: false, processed };
  } finally { working = false; }
}
export function startSocialWorker() {
  const run = () => { void runSocialJobs().catch(() => logger.error({ code: "SOCIAL_WORK_RETRY" }, "Ride social work will retry")); };
  run(); const timer = setInterval(run, 30000); timer.unref();
  return () => clearInterval(timer);
}
