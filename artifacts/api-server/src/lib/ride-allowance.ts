import type { PoolClient } from "pg";
import { z } from "zod/v4";
import { GetRideUsageResponse } from "@workspace/api-zod";

export type RideUsage = z.infer<typeof GetRideUsageResponse>;
export const SHORT_RIDE_MESSAGE = "Ride too short - not counted. Rides under 0.5 miles don't use a free ride.";
export const REWARD_MESSAGE = "Extra ride unlocked! You now have 1 extra ride.";
export const FREE_GARAGE_LIMIT = 1;

/** Account-row lock in readUsage serializes concurrent garage additions. */
export async function requireGarageSlot(client: PoolClient, userId: string) {
  const usage = await readUsage(client, userId);
  if (usage.is_pro) return;
  const result = await client.query("SELECT count(*)::int AS count FROM motorcycles WHERE created_by_id=$1", [userId]);
  if (result.rows[0].count >= FREE_GARAGE_LIMIT) {
    throw Object.assign(new Error("Free accounts can save one motorcycle. Remove your current bike before adding another."), { status: 409 });
  }
}

/** One UTC half-open calendar interval is used for counting, resets and UI labels. */
export function utcMonth(at: Date) {
  const start = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
  const end = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
  return { month: start.toISOString().slice(0, 7), start, end };
}
export function discardRecording(distance: number, durationSeconds: number, pointCount: number) {
  return distance < 0.5 && durationSeconds < 60 && pointCount < 10;
}

/**
 * Must run inside a transaction. The user row is the shared serialization lock
 * for checks, creates, qualifying metric edits, deletions and reward completions.
 * Clock is sampled AFTER acquiring it, avoiding a stale pre-lock month/expiry.
 * at exists for isolated clock-boundary regression tests, never request input.
 */
export async function readUsage(client: PoolClient, userId: string, at?: Date): Promise<RideUsage> {
  const row = (await client.query("SELECT * FROM redline_users WHERE id=$1 FOR UPDATE", [userId])).rows[0];
  if (!row) throw Object.assign(new Error("Sign in to continue."), { status: 401 });
  const now = at ?? (await client.query("SELECT clock_timestamp() AS now")).rows[0].now as Date;
  const { month, start, end } = utcMonth(now);
  let bonus = row.bonus_rides_this_month;
  if (row.bonus_rides_last_reset_month !== month) {
    bonus = 0;
    await client.query("UPDATE redline_users SET bonus_rides_this_month=0,bonus_rides_last_reset_month=$2 WHERE id=$1", [userId, month]);
  }
  const used = (await client.query(
    `SELECT count(*)::int AS count FROM rides WHERE created_by_id=$1
      AND distance_mi>=0.5 AND counts_toward_limit=true AND is_deleted=false
      AND created_date >= $2 AND created_date < $3`,
    [userId, start, end],
  )).rows[0].count;
  const expiry = row.pro_expires_at ? new Date(row.pro_expires_at) : null;
  const isPro = row.subscription_status === "pro" && !!expiry && expiry.getTime() > now.getTime();
  const allowed = 5 + bonus;
  return GetRideUsageResponse.parse({
    user_id: userId, month, timezone: "UTC", used, allowed, bonus, is_pro: isPro,
    can_start: isPro || used < allowed, pro_expires_at: expiry?.toISOString() ?? null,
    server_time: now.toISOString(), next_reset_at: end.toISOString(),
  });
}

export function requireRideCredit(usage: RideUsage) {
  if (!usage.can_start) throw Object.assign(new Error("You've used your free rides this month. Unlock an extra ride to save this recording."), {
    status: 409, code: "RIDE_LIMIT_REACHED", usage,
  });
}

/** Simulation only. Real ad verification must replace this explicit boundary. */
export async function completeReward(client: PoolClient, userId: string, key: string) {
  const usage = await readUsage(client, userId);
  if (usage.is_pro) throw Object.assign(new Error("Pro is active: rides are unlimited and no ad is needed."), { status: 409 });
  const completion = await client.query(
    `INSERT INTO ride_reward_completions(user_id,idempotency_key,completed_month)
     VALUES($1,$2,$3) ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING completed_month`,
    [userId, key, usage.month],
  );
  const granted = !!completion.rowCount;
  const completedMonth: string = granted ? usage.month : (await client.query(
    "SELECT completed_month FROM ride_reward_completions WHERE user_id=$1 AND idempotency_key=$2", [userId, key],
  )).rows[0].completed_month;
  if (granted) {
    await client.query("UPDATE redline_users SET bonus_rides_this_month=bonus_rides_this_month+1 WHERE id=$1", [userId]);
    usage.bonus++;
    usage.allowed++;
    usage.can_start = usage.used < usage.allowed;
  }
  return {
    granted, completed_month: completedMonth, usage,
    message: granted ? REWARD_MESSAGE : completedMonth === usage.month
      ? "This simulated reward was already completed."
      : "This reward was completed in an earlier UTC month. Start a new simulation for this month's bonus.",
  };
}
