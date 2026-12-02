import { randomUUID, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";
import type { Row } from "../redline-models";
import { profileAccessSql } from "../ride-access";
import { ActOnRideSocialBody } from "@workspace/api-zod";
import { inTransaction, privacy, lockPeople, isBlocked, rider, notify, invalidatePerson, fail, userHash, canReadRide, rawPoints, zones, type Sql } from "./store";
import { adult, RETENTION_MS, compareRides, safeMatchingPoints } from "./geometry";
import { requireSharedContent } from "../community-screening";
const required = (value: unknown, label = "Selection") => typeof value === "string" && value.trim() ? value.trim() : fail(400, label + " is required.");
async function targetExists(c: Sql, id: string) {
  if (!(await c.query("SELECT 1 FROM riders WHERE created_by_id=$1", [id])).rowCount) fail(404, "Rider not found.");
}
export async function syncGroupStatus(c: Sql, id: string) {
  const n = (await c.query(`SELECT count(*)::int AS n FROM ride_group_members WHERE group_id=$1 AND status='confirmed'`, [id])).rows[0].n;
  if (n >= 2) {
    await c.query("UPDATE ride_groups SET status='confirmed' WHERE id=$1", [id]);
    await c.query(`UPDATE rides r SET group_id=$1 FROM ride_group_members m WHERE m.group_id=$1
      AND m.status='confirmed' AND m.ride_id=r.id AND r.social_eligible=true AND r.is_deleted=false`, [id]);
  }
}
export async function removeAccount(c: Sql, id: string) {
  // Keep an action receipt without retaining account identifiers or free-text
  // reasons that may repeat personal information about a deleted account.
  await c.query(`UPDATE community_moderation_audit SET reason='Account deleted',fingerprint='redacted',request_key='deleted:'||id,
    reviewer_id=NULL,target_id=NULL,report_id=NULL,content_review_id=NULL
    WHERE reviewer_id=$1 OR target_id=$1 OR report_id IN(SELECT id FROM rider_reports WHERE owner_id=$1 OR target_id=$1)`, [id]);
  // Keep the minimal case needed to reverse a restriction after a reporter leaves,
  // without retaining their identity, original report text, or stale review version.
  await c.query(`UPDATE rider_reports SET owner_id=NULL,reason='Reporter account deleted',review_version=review_version+1 WHERE owner_id=$1`, [id]);
  await c.query("INSERT INTO deleted_accounts(user_hash,pending_auth_id) VALUES($1,$2) ON CONFLICT(user_hash) DO NOTHING", [userHash(id), id]);
  await c.query(`UPDATE ride_groups g SET name='Group ride',host_id=(SELECT user_id FROM ride_group_members
    WHERE group_id=g.id AND user_id<>$1 AND status='confirmed' ORDER BY user_id LIMIT 1)
    WHERE host_id=$1 AND EXISTS(SELECT 1 FROM ride_group_members WHERE group_id=g.id AND user_id<>$1 AND status='confirmed')`, [id]);
  await c.query(`DELETE FROM ride_comments WHERE created_by_id=$1 OR ride_id IN(SELECT id FROM rides WHERE created_by_id=$1)`, [id]);
  await c.query(`DELETE FROM ride_kudos WHERE created_by_id=$1 OR ride_id IN(SELECT id FROM rides WHERE created_by_id=$1)`, [id]);
  await c.query("DELETE FROM friendships WHERE requester_id=$1 OR recipient_id=$1", [id]);
  await c.query("DELETE FROM event_rsvps WHERE created_by_id=$1 OR event_id IN(SELECT id FROM events WHERE created_by_id=$1)", [id]);
  await c.query(`DELETE FROM ride_reminder_deliveries WHERE campaign_id IN(SELECT id FROM ride_reminder_campaigns WHERE owner_id=$1)`, [id]);
  for (const table of ["ride_reminder_campaigns", "ride_reminder_installations", "ride_reminder_accounts"])
    await c.query(`DELETE FROM ${table} WHERE owner_id=$1`, [id]);
  await c.query("DELETE FROM discovery_jobs WHERE user_id=$1", [id]);
  await c.query("DELETE FROM discovered_segments WHERE user_id=$1", [id]);
  await c.query("DELETE FROM discovery_badges WHERE user_id=$1", [id]);
  await c.query("DELETE FROM ride_reward_completions WHERE user_id=$1", [id]);
  for (const table of ["rides", "motorcycles", "events", "road_ratings", "roads", "riders", "redline_media"])
    await c.query(`DELETE FROM ${table} WHERE created_by_id=$1`, [id]);
  await c.query("DELETE FROM redline_users WHERE id=$1", [id]);
  await c.query("UPDATE rides SET group_id=NULL WHERE group_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ride_groups WHERE id=rides.group_id)");
  await c.query("UPDATE rides SET event_id=NULL WHERE event_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM events WHERE id=rides.event_id)");
}
export async function act(userId: string, input: unknown) {
  const data = ActOnRideSocialBody.parse(input);
  if (data.kind === "group.create") await requireSharedContent(userId, "Group", { name: data.name });
  return inTransaction(async c => {
    if (!(await c.query(`SELECT id FROM redline_users WHERE id=$1 FOR ${data.kind === "account.delete" ? "UPDATE" : "KEY SHARE"}`, [userId])).rowCount)
      fail(401, "This account no longer exists.");
    // All commands are authenticated, rate-limited and owner-scoped.
    const rate = (await c.query(`INSERT INTO social_rate_limits(owner_id,attempts) VALUES($1,1)
      ON CONFLICT(owner_id) DO UPDATE SET
      attempts=CASE WHEN social_rate_limits.window_at<now()-interval '1 minute' THEN 1 ELSE social_rate_limits.attempts+1 END,
      window_at=CASE WHEN social_rate_limits.window_at<now()-interval '1 minute' THEN now() ELSE social_rate_limits.window_at END
      RETURNING attempts`, [userId])).rows[0];
    if (rate.attempts > 180) fail(429, "A few too many requests. Try again in a minute.");
    const id = data.target_id ?? "";
    if (data.kind === "upload.begin") {
      const key = required(data.recording_key, "Recording");
      if (data.point_count == null || data.ended_at == null || !Number.isFinite(data.ended_at) ||
        data.ended_at > Date.now() + 5000 || data.ended_at < Date.now() - RETENTION_MS) fail(400, "This GPS upload is outside the retention window.");
      // Phone GPS timestamps can contain fractions of a millisecond. Compare
      // using the same Date precision that was persisted, not the raw number.
      // Individual GPS samples retain their original timestamps.
      const endedAt = new Date(data.ended_at!);
      await c.query(`INSERT INTO ride_uploads(id,owner_id,recording_key,point_count,ended_at)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner_id,recording_key) DO NOTHING`,
        [randomUUID(), userId, key, data.point_count, endedAt]);
      const upload = (await c.query("SELECT * FROM ride_uploads WHERE owner_id=$1 AND recording_key=$2", [userId, key])).rows[0];
      if (upload.point_count !== data.point_count || +upload.ended_at !== endedAt.getTime()) fail(409, "Retry the original recording upload.");
      return { ok: true, id: upload.id };
    }
    if (data.kind === "upload.points") {
      const upload = (await c.query("SELECT * FROM ride_uploads WHERE id=$1 AND owner_id=$2 FOR UPDATE", [id, userId])).rows[0];
      if (!upload) fail(404, "Upload not found.");
      if (+upload.ended_at < Date.now() - RETENTION_MS) fail(410, "This GPS upload expired.");
      if (data.offset == null || !data.points?.length || data.offset + data.points.length > upload.point_count) fail(400, "Invalid GPS upload chunk.");
      const offset = data.offset!, points = data.points!;
      if (points.some(p => p.t > +upload.ended_at + 5000 || p.t < Date.now() - RETENTION_MS)) fail(400, "GPS timestamps do not belong to this ended ride or passed their retention window.");
      const conflicting = await c.query(`SELECT 1 FROM ride_upload_points WHERE upload_id=$1 AND n>=$2 AND n<$3
        AND body<>($4::jsonb -> (n-$2)) LIMIT 1`, [id, offset, offset + points.length, JSON.stringify(points)]);
      if (conflicting.rowCount) fail(409, "The original GPS chunk cannot be replaced.");
      await c.query(`INSERT INTO ride_upload_points(upload_id,n,body)
        SELECT $1,($2::integer+ord-1)::integer,value FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY x(value,ord)
        ON CONFLICT(upload_id,n) DO NOTHING`, [id, offset, JSON.stringify(points)]);
      return { ok: true, id };
    }
    await lockPeople(c, [userId, ...(["block", "unblock", "follow", "unfollow", "report"].includes(data.kind) && id ? [id] : [])]);
    if (data.kind === "privacy.update") {
      const p = await privacy(c, userId);
      const born = data.birth_date ?? p.birth_date;
      if (born && (!/^\d{4}-\d\d-\d\d$/.test(String(born)) || !Number.isFinite(Date.parse(String(born))) ||
        new Date(String(born)).toISOString().slice(0, 10) !== born || Date.parse(String(born)) > Date.now() || Date.parse(String(born)) < Date.UTC(1900, 0, 1)))
        fail(400, "Enter a real birth date as YYYY-MM-DD.");
      const discovery = data.passed_discovery ?? p.passed_discovery;
      if (discovery && !adult(born)) fail(400, "Profile discovery is available only to riders aged 18 or older. Add your birth date first.");
      await c.query(`INSERT INTO privacy_settings(owner_id,group_tagging,passed_discovery,onboarding_done,birth_date)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner_id) DO UPDATE SET group_tagging=$2,passed_discovery=$3,
        onboarding_done=$4,birth_date=$5,updated_at=clock_timestamp()`, [userId, data.group_tagging ?? p.group_tagging,
        discovery && adult(born), data.onboarding_done ?? p.onboarding_done, born]);
      await invalidatePerson(c, userId);
      return { ok: true };
    }
    if (data.kind === "zone.save") {
      if (data.lat == null || data.lng == null || data.radius_m == null) fail(400, "Choose a center and a radius between 200 and 500 metres.");
      if ((await c.query("SELECT 1 FROM privacy_zones WHERE owner_id=$1", [userId])).rowCount! >= 20 && !id) fail(400, "You can keep up to 20 privacy zones.");
      const zoneId = id || randomUUID();
      if (id && !(await c.query("SELECT 1 FROM privacy_zones WHERE id=$1 AND owner_id=$2", [id, userId])).rowCount) fail(404, "Zone not found.");
      await c.query(`INSERT INTO privacy_zones(id,owner_id,label,lat,lng,radius_m) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(id) DO UPDATE SET label=$3,lat=$4,lng=$5,radius_m=$6 WHERE privacy_zones.owner_id=$2`,
        [zoneId, userId, data.label?.trim() || "Private place", data.lat, data.lng, Math.round(data.radius_m!)]);
      await invalidatePerson(c, userId); return { ok: true, id: zoneId };
    }
    if (data.kind === "zone.delete") {
      await c.query("DELETE FROM privacy_zones WHERE id=$1 AND owner_id=$2", [required(id), userId]);
      await invalidatePerson(c, userId); return { ok: true };
    }
    if (data.kind === "account.delete") {
      if (data.confirmation !== "DELETE MY DATA") fail(400, "Type DELETE MY DATA to permanently delete your account and GPS data.");
      await removeAccount(c, userId);
      return { ok: true, message: "Your app data is erased. Your account is signed out and authentication deletion is queued." };
    }
    if (data.kind === "notification.read") {
      await c.query("UPDATE social_notifications SET read=true WHERE id=$1 AND owner_id=$2", [required(id), userId]); return { ok: true };
    }
    if (data.kind === "group.create") {
      const groupId = randomUUID(), code = randomBytes(16).toString("base64url");
      await c.query(`INSERT INTO ride_groups(id,host_id,name,source,invite_code,expires_at)
        VALUES($1,$2,$3,'invite',$4,now()+interval '24 hours')`, [groupId, userId, data.name?.trim() || "Group ride", code]);
      await c.query("INSERT INTO ride_group_members(group_id,user_id,status) VALUES($1,$2,'confirmed')", [groupId, userId]);
      return { ok: true, id: groupId, code };
    }
    if (data.kind === "group.join") {
      const g = (await c.query("SELECT * FROM ride_groups WHERE invite_code=$1 AND source='invite' AND expires_at>now() FOR UPDATE", [required(data.code, "Invite code")])).rows[0];
      if (!g || await isBlocked(c, userId, g.host_id)) fail(404, "This group invite is unavailable or expired.");
      const peers = (await c.query("SELECT user_id FROM ride_group_members WHERE group_id=$1 AND status='confirmed'", [g.id])).rows;
      for (const peer of peers) if (await isBlocked(c, userId, peer.user_id)) fail(404, "This group invite is unavailable.");
      await c.query(`INSERT INTO ride_group_members(group_id,user_id,status) VALUES($1,$2,'confirmed')
        ON CONFLICT(group_id,user_id) DO UPDATE SET status='confirmed'`, [g.id, userId]);
      await syncGroupStatus(c, g.id); return { ok: true, id: g.id };
    }
    if (data.kind === "group.respond") {
      const g = (await c.query(`SELECT g.*,m.ride_id AS mine_ride FROM ride_groups g JOIN ride_group_members m ON g.id=m.group_id
        WHERE g.id=$1 AND m.user_id=$2 AND g.source='detected' AND g.expires_at>now() FOR UPDATE OF g`, [required(id), userId])).rows[0];
      const p = await privacy(c, userId);
      if (!g || !p.group_tagging || !p.is_adult) fail(404, "This suggestion is no longer available.");
      const peers = (await c.query("SELECT user_id,ride_id FROM ride_group_members WHERE group_id=$1 AND user_id<>$2 AND status<>'declined'", [id, userId])).rows;
      if (!peers.length) fail(404, "This suggestion is no longer available.");
      for (const peer of peers) if (await isBlocked(c, userId, peer.user_id)) fail(404, "This suggestion is no longer available.");
      if (!data.decision) fail(400, "Choose confirm or decline.");
      if (data.decision === "confirmed") {
        const mine = (await c.query("SELECT * FROM rides WHERE id=$1 AND social_eligible=true AND is_deleted=false", [g.mine_ride])).rows[0];
        let valid = false;
        if (mine) for (const peer of peers) {
          const peerPrivacy = await privacy(c, peer.user_id);
          if (!peerPrivacy.is_adult || !peerPrivacy.group_tagging || !peer.ride_id ||
            !await canReadRide(c, userId, peer.ride_id) || !await canReadRide(c, peer.user_id, mine.id)) continue;
          const theirs = (await c.query("SELECT * FROM rides WHERE id=$1 AND social_eligible=true AND is_deleted=false", [peer.ride_id])).rows[0];
          if (theirs && compareRides(safeMatchingPoints(await rawPoints(c, mine), await zones(c, userId)),
            safeMatchingPoints(await rawPoints(c, theirs), await zones(c, peer.user_id))).group) { valid = true; break; }
        }
        if (!valid) fail(404, "This suggestion is no longer available.");
      }
      await c.query("UPDATE ride_group_members SET status=$3 WHERE group_id=$1 AND user_id=$2", [id, userId, data.decision]);
      await syncGroupStatus(c, id); return { ok: true, id };
    }
    await targetExists(c, required(id, "Rider"));
    if (id === userId) fail(400, "Choose another rider.");
    if (data.kind === "block") {
      await c.query("INSERT INTO rider_blocks(owner_id,target_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [userId, id]);
      await c.query("DELETE FROM rider_follows WHERE (owner_id=$1 AND target_id=$2) OR (owner_id=$2 AND target_id=$1)", [userId, id]);
      await c.query("DELETE FROM friendships WHERE (requester_id=$1 AND recipient_id=$2) OR (requester_id=$2 AND recipient_id=$1)", [userId, id]);
      await c.query("DELETE FROM social_notifications WHERE (owner_id=$1 AND actor_id=$2) OR (owner_id=$2 AND actor_id=$1)", [userId, id]);
      await invalidatePerson(c, userId); await invalidatePerson(c, id); return { ok: true };
    }
    if (data.kind === "unblock") {
      await c.query("DELETE FROM rider_blocks WHERE owner_id=$1 AND target_id=$2", [userId, id]); return { ok: true };
    }
    if (data.kind === "report") {
      const reason = required(data.reason, "Report details");
      await targetExists(c, id);
      if (id === userId) fail(400, "You cannot report yourself.");
      const existing = (await c.query("SELECT id FROM rider_reports WHERE owner_id=$1 AND target_id=$2 AND reason=$3 AND status='open' ORDER BY created_at LIMIT 1", [userId, id, reason])).rows[0];
      if (existing) return { ok: true, id: existing.id, message: "Report saved for review. You can also block this rider." };
      const n = (await c.query("SELECT count(*)::int n FROM rider_reports WHERE owner_id=$1 AND created_at>now()-interval '1 day'", [userId])).rows[0].n;
      if (n >= 10) fail(429, "Your reports are saved. Please try again tomorrow.");
      const reportId = randomUUID();
      await c.query("INSERT INTO rider_reports(id,owner_id,target_id,reason) VALUES($1,$2,$3,$4)", [reportId, userId, id, reason]);
      return { ok: true, id: reportId, message: "Report saved for review. You can also block this rider." };
    }
    if (data.kind === "unfollow") { await c.query("DELETE FROM rider_follows WHERE owner_id=$1 AND target_id=$2", [userId, id]); return { ok: true }; }
    if (data.kind === "follow") {
      const values: unknown[] = [id];
      const access = profileAccessSql({ id: userId }, v => { values.push(v); return "$" + values.length; }, "r.created_by_id");
      if (!(await c.query(`SELECT 1 FROM riders r WHERE r.created_by_id=$1 AND ${access}`, values)).rowCount) fail(404, "Rider not found.");
      const created = await c.query("INSERT INTO rider_follows(owner_id,target_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING owner_id", [userId, id]);
      if (created.rowCount) {
        const me = await rider(c, userId);
        await notify(c, id, userId, "follow", "@{handle} followed you.", userId, `follow:${userId}:${id}`, { handle: me.handle });
      }
      return { ok: true };
    }
    return fail(400, "Unknown social action.");
  });
}
