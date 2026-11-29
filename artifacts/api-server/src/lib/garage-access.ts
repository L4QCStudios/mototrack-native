import type { PoolClient } from "pg";
import { testBillingEnabled } from "./billing-policy";

/** Trusted table aliases only. One primary (or oldest remaining bike) stays free.
 * Use the same SQL for reads, aggregates, writes, recording and service alerts.
 * No stored bike data or subscription state is changed when access expires.
 */
function garageProSql(ownerColumn: string) {
  return `EXISTS(SELECT 1 FROM redline_users garage_plan
    WHERE garage_plan.id=${ownerColumn} AND garage_plan.subscription_status='pro'
    AND isfinite(garage_plan.pro_expires_at) AND garage_plan.pro_expires_at>clock_timestamp()
    ${testBillingEnabled() ? "" : "AND coalesce(garage_plan.subscription_source,'none')<>'revenuecat_test'"})`;
}
export function unlockedBikeSql(alias = "motorcycles") {
  return `(${garageProSql(`${alias}.created_by_id`)}
    OR ${alias}.id=(SELECT garage_slot.id FROM motorcycles garage_slot
      WHERE garage_slot.created_by_id=${alias}.created_by_id
      ORDER BY garage_slot.is_primary DESC,garage_slot.created_date ASC,garage_slot.id ASC LIMIT 1))`;
}

/** Caller holds the account row FOR UPDATE. Free additions never replace the
 * usable bike, even when the client submits is_primary or legacy dates are odd.
 */
export async function prepareGarageAddition(c: Pick<PoolClient, "query">, owner: string, data: Record<string, any>) {
  if ((await c.query(`SELECT ${garageProSql("$1")} AS pro`, [owner])).rows[0].pro) return;
  const existing = (await c.query(`SELECT id,is_primary FROM motorcycles WHERE created_by_id=$1
    ORDER BY is_primary DESC,created_date ASC,id ASC LIMIT 1 FOR UPDATE`, [owner])).rows[0];
  data.is_primary = !existing;
  if (existing && !existing.is_primary)
    await c.query("UPDATE motorcycles SET is_primary=true,updated_date=now() WHERE id=$1", [existing.id]);
}

export async function requireBikeAccess(c: Pick<PoolClient, "query">, owner: string, bikeId: string) {
  const row = (await c.query(`SELECT id,${garageProSql("motorcycles.created_by_id")} AS is_pro FROM motorcycles WHERE id=$1 AND created_by_id=$2
    AND ${unlockedBikeSql()}`, [bikeId, owner])).rows[0];
  if (!row) throw Object.assign(new Error("This motorcycle is unavailable or locked. Use your free bike or restore Pro access."), { status: 403 });
  return row as { id: string; is_pro: boolean };
}

export function lockedBikeIdentity(bike: Record<string, any>) {
  return { id: bike.id, nickname: bike.nickname, created_by_id: bike.created_by_id,
    created_date: bike.created_date instanceof Date ? bike.created_date.toISOString() : bike.created_date,
    is_primary: bike.is_primary, locked: true };
}
