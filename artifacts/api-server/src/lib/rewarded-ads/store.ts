import { randomBytes, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import type { PoolClient } from "pg";
import { readUsage, utcMonth } from "../ride-allowance";
import { GoogleRewardKeys, rewardError, verifyAdMobQuery, type VerifiedReward } from "./verify";

export async function rewardTransaction<T>(work: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='10s'");
    const result = await work(c); await c.query("COMMIT"); return result;
  }
  catch (e) { await c.query("ROLLBACK"); throw e; }
  finally { c.release(); }
}

/**
 * Server-only preparation for a future, approved native adapter. Not exposed by
 * any current HTTP route. adUnit must come from that adapter's server allowlist,
 * never a client-supplied ad ID. This consent does not replace the provider's UMP.
 */
export async function issueRewardIntent(userId: string, clientKey: string, adUnit: string, consentAccepted: boolean) {
  if (!consentAccepted) rewardError(400, "Consent is required before requesting an ad.");
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(clientKey) || !/^\d{1,30}$/.test(adUnit)) rewardError(400, "Invalid ad request.");
  return rewardTransaction(async c => {
    const usage = await readUsage(c, userId);
    if (usage.is_pro) rewardError(409, "Pro rides are unlimited; no ad is needed.");
    const previous = (await c.query("SELECT * FROM rewarded_ad_intents WHERE user_id=$1 AND client_key=$2", [userId, clientKey])).rows[0];
    if (previous) return previous;
    if ((await c.query("SELECT 1 FROM rewarded_ad_intents WHERE user_id=$1 AND status='pending' AND expires_at>$2", [userId, usage.server_time])).rowCount) {
      rewardError(409, "Finish or cancel the previous ad request first.");
    }
    const count = (await c.query("SELECT count(*)::int AS n FROM rewarded_ad_intents WHERE user_id=$1 AND created_date>$2::timestamptz-interval '1 hour'", [userId, usage.server_time])).rows[0].n;
    if (count >= 10) rewardError(429, "Please wait before requesting another ad.");
    const now = new Date(usage.server_time);
    const expiry = new Date(Math.min(now.getTime() + 30 * 60_000, new Date(usage.next_reset_at).getTime()));
    return (await c.query(`INSERT INTO rewarded_ad_intents(id,user_id,client_key,subject,ad_unit,month,created_date,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [randomUUID(), userId, clientKey, randomBytes(32).toString("base64url"), adUnit, usage.month, now, expiry])).rows[0];
  });
}

export async function cancelRewardIntent(userId: string, intentId: string) {
  return rewardTransaction(async c => {
    await readUsage(c, userId); // Same lock order as callbacks and saves.
    const row = (await c.query("SELECT * FROM rewarded_ad_intents WHERE user_id=$1 AND id=$2 FOR UPDATE", [userId, intentId])).rows[0];
    if (!row) rewardError(404, "Ad request not found.");
    if (row.status === "pending") await c.query("UPDATE rewarded_ad_intents SET status='cancelled' WHERE id=$1", [intentId]);
  });
}

async function applyVerifiedReward(c: PoolClient, proof: VerifiedReward) {
  const found = (await c.query("SELECT user_id FROM rewarded_ad_intents WHERE id=$1", [proof.intentId])).rows[0];
  if (!found) rewardError(404, "Ad request not found.");
  const usage = await readUsage(c, found.user_id);
  const intent = (await c.query("SELECT * FROM rewarded_ad_intents WHERE id=$1 FOR UPDATE", [proof.intentId])).rows[0];
  if (!intent || intent.subject !== proof.subject || intent.ad_unit !== proof.adUnit) rewardError(400, "Reward does not match its ad request.");
  const prior = (await c.query("SELECT * FROM rewarded_ad_receipts WHERE provider='admob' AND transaction_id=$1", [proof.transactionId])).rows[0];
  if (prior) {
    if (prior.intent_id !== intent.id || prior.payload_sha256 !== proof.payloadHash) rewardError(409, "Reward transaction already used.");
    return { granted: false, outcome: prior.outcome, usage };
  }
  if (proof.timestamp < new Date(intent.created_date).getTime() - 30_000 || proof.timestamp >= new Date(intent.expires_at).getTime()) {
    rewardError(400, "Reward was earned outside its ad request.");
  }
  const expired = usage.month !== intent.month || utcMonth(new Date(proof.timestamp)).month !== intent.month ||
    proof.timestamp < new Date(usage.server_time).getTime() - 48 * 60 * 60_000 ||
    new Date(usage.server_time).getTime() > new Date(intent.expires_at).getTime() + 48 * 60 * 60_000;
  const outcome = intent.status !== "pending" ? (intent.status === "granted" ? "expired" : intent.status)
    : expired ? "expired" : usage.is_pro ? "pro" : "granted";
  const inserted = await c.query(`INSERT INTO rewarded_ad_receipts(provider,transaction_id,intent_id,payload_sha256,completed_month,outcome)
    VALUES('admob',$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING transaction_id`,
  [proof.transactionId, intent.id, proof.payloadHash, intent.month, outcome]);
  if (!inserted.rowCount) {
    // A concurrent callback for another account/intent may have won the unique
    // transaction while we held this account's lock. Never grant a second time.
    rewardError(409, "Reward transaction already used.");
  }
  if (intent.status === "pending") await c.query("UPDATE rewarded_ad_intents SET status=$2 WHERE id=$1", [intent.id, outcome]);
  if (outcome === "granted") {
    await c.query("UPDATE redline_users SET bonus_rides_this_month=bonus_rides_this_month+1 WHERE id=$1", [intent.user_id]);
  }
  return { granted: outcome === "granted", outcome, usage: await readUsage(c, intent.user_id) };
}

const googleKeys = new GoogleRewardKeys();
/** The only prepared credit-grant entry point requires Google's signed query. */
export async function processAdMobCallback(rawQuery: string, keys: Pick<GoogleRewardKeys, "get"> = googleKeys) {
  const proof = await verifyAdMobQuery(rawQuery, keys);
  return rewardTransaction(c => applyVerifiedReward(c, proof));
}
