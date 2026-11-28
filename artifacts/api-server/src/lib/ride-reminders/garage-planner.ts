import { randomUUID } from "node:crypto";
import { inAccount } from "./store";
import { garageMileage, SERVICES } from "../garage";

/** Cycles survive preference changes, token rotations and worker restarts. */
export async function planGarage(owner: string, now: Date) {
  await inAccount(owner, async (c, account) => {
    if (!account.garage_enabled) return;
    const devices = (await c.query("SELECT * FROM ride_reminder_installations WHERE owner_id=$1", [owner])).rows;
    if (devices.some(d => d.phase === "recording" || d.phase === "paused")) return;
    const targets = devices.filter(d => d.token);
    if (!targets.length) return;
    for (const bike of await garageMileage(c, owner)) for (const kind of SERVICES) {
      if (!bike[kind].due) continue;
      const key = `garage:${bike.id}:${kind}:${bike[kind].cycle}`;
      const message = `${bike.nickname.slice(0,80)}: recorded mileage reached MotoTrack's ${kind === "oil" ? "oil" : "tire"} service preset. Check Garage and your motorcycle's service guidance.`;
      const campaign = (await c.query(`INSERT INTO ride_reminder_campaigns
        (id,owner_id,kind,motorcycle_id,campaign_key,period_key,consent_key,message,created_at,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'9999-12-31')
        ON CONFLICT(owner_id,campaign_key) DO UPDATE SET consent_key=EXCLUDED.consent_key,message=EXCLUDED.message
        RETURNING id`, [randomUUID(), owner, kind, bike.id, key, bike[kind].cycle, account.garage_consent_key, message, now])).rows[0];
      for (const device of targets) {
        // Only known-not-sent cancellation can be revived. Never replay accepted,
        // uncertain, dispatching, failed or receipt outcomes.
        await c.query(`INSERT INTO ride_reminder_deliveries(id,campaign_id,installation_id,token,next_attempt_at)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT(campaign_id,installation_id) DO UPDATE
          SET state='pending',token=EXCLUDED.token,next_attempt_at=EXCLUDED.next_attempt_at
          WHERE ride_reminder_deliveries.state='cancelled'`,
        [randomUUID(), campaign.id, device.id, device.token, now]);
      }
    }
  });
}
