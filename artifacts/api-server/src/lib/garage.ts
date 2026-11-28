import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { MarkGarageServiceResponse } from "@workspace/api-zod";
import { lockedBikeIdentity, unlockedBikeSql } from "./garage-access";
type GarageBikeMileage = ReturnType<typeof MarkGarageServiceResponse.parse>;

export const SERVICES = ["oil", "tire"] as const;
export type Service = typeof SERVICES[number];
export const SERVICE_INTERVALS = { oil: 3000, tire: 6000 } as const;
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0;
export function serviceMileage(bike: Record<string, any>, tracked: number): GarageBikeMileage {
  const service = (kind: Service) => {
    const baseline = finite(bike[kind === "oil" ? "oil_change_mi" : "tire_change_mi"]);
    const since = Math.max(0, tracked - baseline);
    return { baseline_mi: baseline, since_mi: since, interval_mi: SERVICE_INTERVALS[kind],
      due: since >= SERVICE_INTERVALS[kind], cycle: bike[`${kind}_service_cycle`] ?? `legacy:${baseline}` };
  };
  return { id: bike.id, tracked_mi: tracked, oil: service("oil"), tire: service("tire") };
}
export async function garageMileage(c: Pick<PoolClient, "query">, owner: string) {
  // No feed limit, visibility/credit filter, device queue or cross-owner attribution.
  const bikes = (await c.query(`SELECT b.*,COALESCE(r.miles,0)::float8 AS tracked_mi FROM motorcycles b
    LEFT JOIN (SELECT motorcycle_id,SUM(distance_mi) AS miles FROM rides
      WHERE created_by_id=$1 AND is_deleted=false AND distance_mi>=0 AND distance_mi<'Infinity'::float8
      GROUP BY motorcycle_id) r ON r.motorcycle_id=b.id
    WHERE b.created_by_id=$1 AND ${unlockedBikeSql("b")} ORDER BY b.created_date,b.id`, [owner])).rows;
  return bikes.map(b => ({ ...serviceMileage(b, b.tracked_mi), nickname: b.nickname as string }));
}
export async function garageOverview(c: Pick<PoolClient, "query">, owner: string) {
  const bikes = (await c.query("SELECT * FROM motorcycles WHERE created_by_id=$1 ORDER BY is_primary DESC,created_date,id", [owner])).rows;
  const available = new Map((await garageMileage(c, owner)).map(b => [b.id, b]));
  return bikes.map(b => {
    const mileage = available.get(b.id);
    return mileage
      ? { ...mileage, nickname: b.nickname, locked: false, motorcycle: Object.fromEntries(Object.entries({ ...b, locked: false }).filter(([, value]) => value != null)) }
      : { id: b.id, nickname: b.nickname, locked: true, motorcycle: lockedBikeIdentity(b) };
  });
}
export async function cancelServiceAlerts(c: PoolClient, owner: string, bike?: string, service?: Service) {
  await c.query(`UPDATE ride_reminder_deliveries d SET state='cancelled'
    FROM ride_reminder_campaigns p WHERE p.id=d.campaign_id AND p.owner_id=$1
    AND p.kind IN ('oil','tire') AND ($2::text IS NULL OR p.motorcycle_id=$2)
    AND ($3::text IS NULL OR p.kind=$3) AND d.state IN ('pending','retry')`,
  [owner, bike ?? null, service ?? null]);
}
export function baselineCycles(data: Record<string, any>, previous: Record<string, any>) {
  // Generic historical baseline edits remain supported; ordinary edits never reset a cycle.
  for (const service of SERVICES) {
    const field = service === "oil" ? "oil_change_mi" : "tire_change_mi";
    if (data[field] !== undefined && data[field] !== previous[field]) data[`${service}_service_cycle`] = randomUUID();
  }
}
