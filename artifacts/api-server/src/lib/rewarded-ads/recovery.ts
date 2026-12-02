import { createHash, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import type { PoolClient } from "pg";
import { processAdMobCallback, rewardTransaction } from "./store";
import { GoogleRewardKeys, inspectAdMobQuery } from "./verify";

export const RECOVERY_LIMITS = Object.freeze({
  bytes: 8192, rows: 2000, perIntent: 3, perIntentMinute: 6, perMinute: 120,
  concurrentIntakes: 8, retentionMs: 48 * 60 * 60_000, leaseMs: 120_000,
  maxAttempts: 128, batch: 20,
});
const keys = new GoogleRewardKeys();
let intakes = 0;
const ensureMetrics = (c: PoolClient) => c.query("INSERT INTO rewarded_ad_recovery_metrics(id) VALUES('admob') ON CONFLICT DO NOTHING");
const lockCapacity = async (c: PoolClient) =>
  (await c.query("SELECT pg_try_advisory_xact_lock(481948,1) AS locked")).rows[0].locked as boolean;

type IntakeResult = { accepted: true; duplicate: boolean } | {
  accepted: false; reason: "busy" | "ineligible" | "rate" | "capacity";
};

/**
 * PREPARED INTERNAL ADAPTER ONLY. No current public route calls this function.
 * A future provider callback may acknowledge delivery only after this commits.
 * This stores UNVERIFIED evidence, never a client completion or earned credit.
 */
export async function intakeRewardCallback(rawQuery: string): Promise<IntakeResult> {
  if (intakes >= RECOVERY_LIMITS.concurrentIntakes) return { accepted: false, reason: "busy" };
  intakes++;
  try {
    const fields = inspectAdMobQuery(rawQuery); // Bounded syntax, no network/credit.
    const digest = createHash("sha256").update(rawQuery).digest("hex");
    return await rewardTransaction(async c => {
      await c.query("SET LOCAL lock_timeout='2s'");
      await c.query("SET LOCAL statement_timeout='5s'");
      const found = (await c.query("SELECT user_id FROM rewarded_ad_intents WHERE id=$1", [fields.intentId])).rows[0];
      if (!found) return { accepted: false, reason: "ineligible" };
      // Account-before-intent order matches grants/deletion; deletion cannot
      // leave raw bytes orphaned between our eligibility lookup and insert.
      if (!(await c.query("SELECT id FROM redline_users WHERE id=$1 FOR KEY SHARE", [found.user_id])).rowCount)
        return { accepted: false, reason: "ineligible" };
      const intent = (await c.query("SELECT * FROM rewarded_ad_intents WHERE id=$1 FOR UPDATE", [fields.intentId])).rows[0];
      if (!intent || intent.subject !== fields.subject || intent.ad_unit !== fields.adUnit ||
          fields.timestamp < +new Date(intent.created_date) - 30_000 ||
          fields.timestamp >= +new Date(intent.expires_at))
        return { accepted: false, reason: "ineligible" };
      if (!await lockCapacity(c)) return { accepted: false, reason: "busy" };
      await ensureMetrics(c);
      const now = (await c.query("SELECT clock_timestamp() AS now")).rows[0].now as Date;
      const perIntentFresh = intent.callback_window_at && +new Date(intent.callback_window_at) > +now - 60_000;
      if (perIntentFresh && intent.callback_window_count >= RECOVERY_LIMITS.perIntentMinute) {
        await c.query("UPDATE rewarded_ad_recovery_metrics SET limited=limited+1,last_limited_at=clock_timestamp() WHERE id='admob'");
        return { accepted: false, reason: "rate" };
      }
      await c.query(`UPDATE rewarded_ad_intents SET callback_window_at=$2,callback_window_count=$3 WHERE id=$1`,
        [intent.id, perIntentFresh ? intent.callback_window_at : now, perIntentFresh ? intent.callback_window_count + 1 : 1]);
      const control = (await c.query("SELECT * FROM rewarded_ad_recovery_metrics WHERE id='admob' FOR UPDATE")).rows[0];
      const fresh = +new Date(control.window_at) > +now - 60_000;
      if (fresh && control.window_count >= RECOVERY_LIMITS.perMinute) {
        await c.query("UPDATE rewarded_ad_recovery_metrics SET limited=limited+1,last_limited_at=clock_timestamp() WHERE id='admob'");
        return { accepted: false, reason: "rate" };
      }
      await c.query("UPDATE rewarded_ad_recovery_metrics SET window_at=$1,window_count=$2 WHERE id='admob'",
        [fresh ? control.window_at : now, fresh ? control.window_count + 1 : 1]);
      // Never extend a duplicate's expiry or next retry; floods cannot keep
      // unverified data alive or postpone the legitimate worker.
      if ((await c.query("SELECT 1 FROM rewarded_ad_inbox WHERE digest=$1", [digest])).rowCount)
        return { accepted: true, duplicate: true };
      await purgeExpired(c, now);
      const sizes = (await c.query(`SELECT count(*)::int AS total,
        count(*) FILTER(WHERE intent_id=$1)::int AS owned FROM rewarded_ad_inbox`, [intent.id])).rows[0];
      if (sizes.total >= RECOVERY_LIMITS.rows || sizes.owned >= RECOVERY_LIMITS.perIntent) {
        await c.query("UPDATE rewarded_ad_recovery_metrics SET limited=limited+1,last_limited_at=clock_timestamp() WHERE id='admob'");
        return { accepted: false, reason: "capacity" };
      }
      const expiresAt = new Date(Math.min(+now + RECOVERY_LIMITS.retentionMs, fields.timestamp + RECOVERY_LIMITS.retentionMs));
      if (+expiresAt <= +now) return { accepted: false, reason: "ineligible" };
      await c.query(`INSERT INTO rewarded_ad_inbox(digest,intent_id,raw_query,created_at,expires_at,next_attempt_at)
        VALUES($1,$2,$3,$4,$5,$4)`, [digest, intent.id, rawQuery, now, expiresAt]);
      await c.query("UPDATE rewarded_ad_recovery_metrics SET accepted=accepted+1 WHERE id='admob'");
      return { accepted: true, duplicate: false };
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && ["55P03", "57014"].includes(String(error.code)))
      return { accepted: false, reason: "busy" };
    throw error;
  } finally { intakes--; }
}

async function purgeExpired(c: PoolClient, now: Date) {
  // Respect live leases. A slow/stopped process can hold bytes at most one lease
  // beyond expiry; a restarted worker never verifies/grants an expired item.
  const deleted = await c.query(`DELETE FROM rewarded_ad_inbox WHERE (expires_at<=$1 OR attempts>=$2)
    AND (lease_until IS NULL OR lease_until<=$1) RETURNING expires_at`, [now, RECOVERY_LIMITS.maxAttempts]);
  if (deleted.rowCount) {
    const expired = deleted.rows.filter(row => +new Date(row.expires_at) <= +now).length;
    await c.query("UPDATE rewarded_ad_recovery_metrics SET expired=expired+$1,rejected=rejected+$2 WHERE id='admob'", [expired, deleted.rowCount - expired]);
  }
}

/**
 * Bounded, restart-safe drain. SKIP LOCKED + expiring, fenced leases allow
 * multiple processes. Provider I/O never holds a database lock.
 */
export async function recoverRewardCallbacks(options: { keys?: Pick<GoogleRewardKeys, "get">; now?: Date; limit?: number } = {}) {
  const requested = Number.isFinite(options.limit) ? options.limit! : RECOVERY_LIMITS.batch;
  const limit = Math.max(1, Math.min(RECOVERY_LIMITS.batch, Math.floor(requested)));
  const processed = { completed: 0, retried: 0, rejected: 0 };
  await rewardTransaction(async c => {
    await ensureMetrics(c);
    if (await lockCapacity(c)) {
      await c.query("SELECT id FROM rewarded_ad_recovery_metrics WHERE id='admob' FOR UPDATE");
      await purgeExpired(c, options.now ?? new Date());
    }
    await c.query("UPDATE rewarded_ad_recovery_metrics SET last_run_at=clock_timestamp() WHERE id='admob'");
  });
  for (let i = 0; i < limit; i++) {
    const now = options.now ?? new Date(), token = randomUUID();
    const row = (await pool.query(`UPDATE rewarded_ad_inbox SET lease_token=$2,lease_until=$3,attempts=attempts+1
      WHERE digest=(SELECT digest FROM rewarded_ad_inbox WHERE next_attempt_at<=$1 AND expires_at>$1
        AND attempts<$4 AND (lease_until IS NULL OR lease_until<=$1)
        ORDER BY next_attempt_at,digest FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING digest,raw_query,attempts,expires_at`, [now, token, new Date(+now + RECOVERY_LIMITS.leaseMs), RECOVERY_LIMITS.maxAttempts])).rows[0];
    if (!row) break;
    let result: keyof typeof processed = "completed";
    try {
      // A crash after this COMMIT but before inbox deletion is safe: the receipt
      // deduplication and account/intent locks remain authoritative on replay.
      await processAdMobCallback(row.raw_query, options.keys ?? keys);
    } catch (error) {
      const e = (error && typeof error === "object" ? error : {}) as { status?: number; code?: string };
      result = e.code === "REWARD_UNKNOWN_KEY" || !e.status || e.status >= 500 ? "retried" : "rejected";
    }
    if (result === "retried" && row.attempts >= RECOVERY_LIMITS.maxAttempts) result = "rejected";
    const retryMs = Math.min(30 * 60_000, 30_000 * 2 ** Math.min(row.attempts - 1, 7));
    const finalResult = result;
    await rewardTransaction(async c => {
      // Same metrics-before-inbox order as intake/expiry cleanup.
      await c.query("SELECT id FROM rewarded_ad_recovery_metrics WHERE id='admob' FOR UPDATE");
      const changed = finalResult === "retried"
        ? await c.query(`UPDATE rewarded_ad_inbox SET lease_token=NULL,lease_until=NULL,next_attempt_at=$3
            WHERE digest=$1 AND lease_token=$2`, [row.digest, token, new Date(+now + retryMs)])
        : await c.query("DELETE FROM rewarded_ad_inbox WHERE digest=$1 AND lease_token=$2", [row.digest, token]);
      if (!changed.rowCount) return; // Deleted account or a newer lease owns it.
      // Fixed allowlist, never interpolate an error or callback field into SQL.
      const metric = finalResult === "completed" ? "completed" : finalResult === "retried" ? "retried" : "rejected";
      await c.query(`UPDATE rewarded_ad_recovery_metrics SET ${metric}=${metric}+1,
        last_success_at=CASE WHEN $1 THEN clock_timestamp() ELSE last_success_at END,
        last_retry_at=CASE WHEN $2 THEN clock_timestamp() ELSE last_retry_at END WHERE id='admob'`, [finalResult === "completed", finalResult === "retried"]);
      processed[finalResult]++;
    });
  }
  return processed;
}

/** Aggregate-only operations output: no raw queries, subjects, IDs or signatures. */
export async function rewardRecoveryHealth(now = new Date()) {
  const queue = (await pool.query(`SELECT count(*)::int AS pending,
    count(*) FILTER(WHERE next_attempt_at<=$1 AND expires_at>$1 AND (lease_until IS NULL OR lease_until<=$1))::int AS due,
    count(*) FILTER(WHERE lease_until>$1)::int AS leased,
    count(*) FILTER(WHERE expires_at<=$1)::int AS expired_pending,
    COALESCE(max(EXTRACT(epoch FROM ($1::timestamptz-created_at))),0)::float8 AS oldest_seconds,
    COALESCE(sum(octet_length(raw_query)),0)::int AS stored_bytes
    FROM rewarded_ad_inbox`, [now])).rows[0];
  const metrics = (await pool.query(`SELECT accepted,limited,completed,retried,rejected,expired,last_run_at,last_success_at,last_limited_at,last_retry_at
    FROM rewarded_ad_recovery_metrics WHERE id='admob'`)).rows[0] ?? null;
  const workerStale = queue.pending > 0 && (!metrics?.last_run_at || +now - +new Date(metrics.last_run_at) > 5 * 60_000);
  return { ...queue, metrics, alerts: {
    worker_stale: workerStale,
    backlog: queue.pending >= RECOVERY_LIMITS.rows * .8,
    verification_delayed: queue.pending > 0 && queue.oldest_seconds >= 15 * 60,
    expired_pending: queue.expired_pending > 0,
    intake_limited: !!metrics?.last_limited_at && +now - +new Date(metrics.last_limited_at) < 5 * 60_000,
    verification_unavailable: queue.pending > 0 && !!metrics?.last_retry_at && +now - +new Date(metrics.last_retry_at) < 5 * 60_000,
  }, ads_available: false as const };
}
