import { INACTIVITY_HOURS } from "./policy";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { pool } from "@workspace/db";
import type { PoolClient } from "pg";

export const hashProof = (secret: string) => createHash("sha256").update(secret).digest("hex");
export function validProof(secret: string, hash: string) {
  const actual = Buffer.from(hashProof(secret));
  const expected = Buffer.from(hash);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
// Every mutator and dispatcher locks the same user row first. Ride saves already do.
export async function lockAccount(client: PoolClient, owner: string) {
  await client.query("SELECT id FROM redline_users WHERE id=$1 FOR UPDATE", [owner]);
  await client.query(`INSERT INTO ride_reminder_accounts(owner_id,period_key,consent_key,last_saved_at)
    SELECT $1,$2,$3,MAX(created_date) FROM rides WHERE created_by_id=$1
    ON CONFLICT(owner_id) DO NOTHING`, [owner, randomUUID(), randomUUID()]);
  return (await client.query("SELECT * FROM ride_reminder_accounts WHERE owner_id=$1", [owner])).rows[0];
}
export async function inAccount<T>(owner: string, fn: (client: PoolClient, state: any) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const state = await lockAccount(client, owner);
    const value = await fn(client, state);
    await client.query("COMMIT");
    return value;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
export async function recordSuccessfulRide(client: PoolClient, owner: string) {
  await lockAccount(client, owner);
  await client.query(`UPDATE ride_reminder_accounts SET last_saved_at=clock_timestamp(),period_key=$2 WHERE owner_id=$1`,
    [owner, randomUUID()]);
  // Old pending campaigns cannot later revive, even after deletion of this ride.
  await client.query(`UPDATE ride_reminder_deliveries d SET state='cancelled'
    FROM ride_reminder_campaigns c WHERE c.id=d.campaign_id AND c.owner_id=$1 AND c.kind='inactivity'
    AND d.state IN ('pending','retry')`, [owner]);
}
export async function settings(client: PoolClient, owner: string) {
  const state = (await client.query("SELECT enabled,garage_enabled,event_enabled FROM ride_reminder_accounts WHERE owner_id=$1", [owner])).rows[0];
  const devices = (await client.query("SELECT count(*)::int AS n FROM ride_reminder_installations WHERE owner_id=$1 AND token IS NOT NULL", [owner])).rows[0].n;
  return { enabled: state.enabled, garage_enabled: state.garage_enabled, event_enabled: state.event_enabled, registered_devices: devices, calendar_timezone: "UTC", inactivity_hours: INACTIVITY_HOURS,
    excluded_months: [12, 1, 2], summer_kickoff: "06-01" };
}
