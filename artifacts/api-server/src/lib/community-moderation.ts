import { randomUUID, createHash } from "node:crypto";
import { pool } from "@workspace/db";
import { inTransaction, lockPeople, invalidatePerson, fail, type Sql } from "./social/store";
import type { Row } from "./redline-models";
import { normalizedCommunityPhoto } from "./community-screening";

export async function isReviewer(c: Sql, userId: string) {
  return !!(await c.query("SELECT 1 FROM community_reviewers WHERE user_id=$1", [userId])).rowCount;
}
async function requireReviewer(c: Sql, userId: string) {
  if (!await isReviewer(c, userId)) fail(403, "Moderator permission required.");
}
export async function communityReports(userId: string, page: number) {
  return inTransaction(async c => {
    await requireReviewer(c, userId);
    const reports: Row[] = (await c.query(`SELECT r.id,r.target_id,r.reason,r.status,r.review_version,r.created_at,
      COALESCE(s.active,false) AS restricted FROM rider_reports r
      LEFT JOIN community_restrictions s ON s.user_id=r.target_id
      ORDER BY (r.status='open') DESC,r.created_at DESC,r.id LIMIT 21 OFFSET $1`, [(page - 1) * 20])).rows;
    const has_more = reports.length > 20;
    for (const report of reports.slice(0, 20)) {
      // Intentionally no reporter identity, email, birth date, route, or coordinates.
      report.previews = (await c.query(`SELECT 'Rider' AS entity,id,
          concat_ws(E'\\n',display_name,handle,bio) AS text FROM riders WHERE created_by_id=$1
        UNION ALL SELECT 'Ride',id,concat_ws(E'\\n',title,notes) FROM rides
          WHERE created_by_id=$1 AND visibility='public' AND is_deleted=false
        UNION ALL SELECT 'Event',id,concat_ws(E'\\n',title,description) FROM events WHERE created_by_id=$1
        UNION ALL SELECT 'RideComment',c.id,c.body FROM ride_comments c JOIN rides r ON r.id=c.ride_id
          WHERE c.created_by_id=$1 AND c.community_private IS NOT TRUE AND r.visibility='public' AND r.is_deleted=false
        LIMIT 30`, [report.target_id])).rows;
      report.created_at = report.created_at.toISOString();
    }
    return { reports: reports.slice(0, 20), has_more };
  });
}
export async function reviewCommunityReport(userId: string, id: string, data: {
  action: "restrict" | "restore" | "dismiss"; reason: string; version: number; request_key: string;
}) {
  return inTransaction(async c => {
    // Membership is rechecked inside the decision transaction, including replays.
    const role = (await c.query("SELECT user_id FROM community_reviewers WHERE user_id=$1 FOR SHARE", [userId])).rowCount;
    if (!role) fail(403, "Moderator permission required.");
    if (!data.reason.trim()) fail(400, "Write a reason for the decision.");
    const fingerprint = createHash("sha256").update(JSON.stringify([id, data.action, data.reason.trim(), data.version])).digest("hex");
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["community-decision:" + userId]);
    const prior = (await c.query("SELECT * FROM community_moderation_audit WHERE reviewer_id=$1 AND request_key=$2", [userId, data.request_key])).rows[0];
    if (prior) {
      if (prior.fingerprint !== fingerprint) fail(409, "This request key belongs to a different decision.");
      return { ok: true, id: prior.id, action: prior.action };
    }
    const target = (await c.query("SELECT target_id FROM rider_reports WHERE id=$1", [id])).rows[0];
    if (!target) fail(404, "Report not found.");
    // One account can have several cases. Serialize the account before any
    // case row so different reviewers cannot deadlock or use stale case state.
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["community-target:" + target.target_id]);
    const report = (await c.query("SELECT * FROM rider_reports WHERE id=$1 FOR UPDATE", [id])).rows[0];
    if (!report) fail(404, "Report not found.");
    if (report.review_version !== data.version) fail(409, "This report changed. Refresh before deciding.");
    if (report.target_id === userId && data.action !== "dismiss") fail(400, "You cannot change your own moderation restriction.");
    await lockPeople(c, [report.target_id]);
    if (data.action !== "dismiss") {
      await c.query(`INSERT INTO community_restrictions(user_id,active) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET active=excluded.active,updated_at=now()`, [report.target_id, data.action === "restrict"]);
      await invalidatePerson(c, report.target_id);
      await c.query("UPDATE rider_reports SET review_version=review_version+1 WHERE target_id=$1 AND id<>$2", [report.target_id, id]);
      if (data.action === "restrict") {
        await c.query("UPDATE social_notifications SET push_state='cancelled' WHERE actor_id=$1 AND push_state='pending'", [report.target_id]);
      }
    }
    await c.query("UPDATE rider_reports SET status='closed',review_version=review_version+1 WHERE id=$1", [id]);
    const audit = randomUUID();
    await c.query(`INSERT INTO community_moderation_audit(id,reviewer_id,target_id,report_id,action,reason,request_key,fingerprint)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [audit, userId, report.target_id, id, data.action, data.reason.trim(), data.request_key, fingerprint]);
    return { ok: true, id: audit, action: data.action };
  });
}

export async function communityContentReviews(userId: string) {
  const reviewer = await isReviewer(pool, userId);
  // A killed screening request must not look like processing forever.
  await pool.query(`UPDATE community_content_reviews SET state='held',reason='screening_interrupted',updated_at=now()
    WHERE state='checking' AND updated_at<now()-interval '2 minutes' AND ($2::boolean OR owner_id=$1)`, [userId, reviewer]);
  const rows = (await pool.query(`SELECT id,entity,state,reason,summary,version,updated_at,photo_ids FROM community_content_reviews
    WHERE (($2::boolean AND state IN('checking','held')) OR (NOT $2::boolean AND owner_id=$1 AND state<>'approved'))
    ORDER BY created_at ASC,id ASC LIMIT 50`, [userId, reviewer])).rows;
  return { reviews: rows.map(row => ({
    id: row.id, entity: row.entity, state: row.state, reason: row.reason, summary: row.summary,
    version: row.version + ":" + row.updated_at.toISOString(),
    photo_paths: row.photo_ids.map((media: string) => `/api/redline/moderation/content/${row.id}/photo/${media}`),
  })) };
}
export async function communityReviewPhoto(userId: string, reviewId: string, mediaId: string) {
  const review = (await pool.query("SELECT owner_id,photo_ids FROM community_content_reviews WHERE id=$1", [reviewId])).rows[0];
  if (!review || review.owner_id !== userId && !await isReviewer(pool, userId) || !review.photo_ids.includes(mediaId)) fail(404, "Photo not available.");
  const media = (await pool.query("SELECT base64 FROM redline_media WHERE id=$1 AND created_by_id=$2", [mediaId, review.owner_id])).rows[0];
  if (!media) fail(404, "Photo not available.");
  try { return await normalizedCommunityPhoto(Buffer.from(media.base64, "base64")); }
  catch { return fail(415, "This photo cannot be previewed safely. Ask the rider to upload a still image."); }
}
export async function reviewCommunityContent(userId: string, id: string, data: {
  action: "approve" | "reject"; reason: string; version: string; request_key: string; photos_reviewed?: boolean;
}) {
  return inTransaction(async c => {
    if (!(await c.query("SELECT user_id FROM community_reviewers WHERE user_id=$1 FOR SHARE", [userId])).rowCount) fail(403, "Moderator permission required.");
    if (!data.reason.trim()) fail(400, "Write a reason for the decision.");
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["community-decision:" + userId]);
    const fingerprint = createHash("sha256").update(JSON.stringify([id, data.action, data.reason.trim(), data.version])).digest("hex");
    const prior = (await c.query("SELECT * FROM community_moderation_audit WHERE reviewer_id=$1 AND request_key=$2", [userId, data.request_key])).rows[0];
    if (prior) {
      if (prior.fingerprint !== fingerprint) fail(409, "This request key belongs to a different decision.");
      return { ok: true, id: prior.id, action: prior.action.replace(/^content\./, "") };
    }
    const review = (await c.query("SELECT * FROM community_content_reviews WHERE id=$1 FOR UPDATE", [id])).rows[0];
    if (!review) fail(404, "Content review not found.");
    if (data.version !== review.version + ":" + review.updated_at.toISOString()) fail(409, "This review changed. Refresh before deciding.");
    if (review.owner_id === userId) fail(400, "You cannot approve or reject your own content.");
    if (data.action === "approve" && ["upload_photo_in_app", "photo_unreadable", "screening"].includes(review.reason))
      fail(400, "This content needs a new in-app photo upload or completed screening before it can be approved.");
    if (data.action === "approve" && review.photo_ids.length && data.photos_reviewed !== true)
      fail(400, "Review every photo and confirm that you checked them before approving.");
    await c.query("UPDATE community_content_reviews SET state=$2,reason='human_review',version=$3,updated_at=now() WHERE id=$1", [id, data.action === "approve" ? "approved" : "rejected", randomUUID()]);
    const audit = randomUUID();
    await c.query(`INSERT INTO community_moderation_audit(id,reviewer_id,target_id,content_review_id,action,reason,request_key,fingerprint)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [audit, userId, review.owner_id, id, "content." + data.action, data.reason.trim(), data.request_key, fingerprint]);
    // Approval only lets the rider resubmit the same fingerprint. It never
    // restores a ride's audience or publishes a previously blocked draft.
    return { ok: true, id: audit, action: data.action };
  });
}

