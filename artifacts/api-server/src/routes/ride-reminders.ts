import { Router, type Request, type Response, type NextFunction } from "express";
import { randomUUID } from "node:crypto";
import {
  UpdateRideRemindersBody, RegisterRideReminderInstallationBody,
  DetachRideReminderInstallationBody, UpdateRideReminderPresenceBody,
} from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { identity } from "../lib/redline-identity";
import { hashProof, inAccount, settings, validProof } from "../lib/ride-reminders/store";
import { cancelServiceAlerts } from "../lib/garage";

const router = Router();
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const route = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(error => {
    // Database uniqueness errors can include the push token in their detail. Never forward raw errors to the request logger.
    if (error?.name === "ZodError") { res.status(400).json({ error: "Invalid reminder request." }); return; }
    const status = error?.code === "23505" ? 409 : Number.isInteger(error?.status) ? error.status : 500;
    const message = status < 500 && error?.code !== "23505" ? error.message : "Could not update ride reminders. Please retry.";
    next(Object.assign(new Error(message), { status }));
  }); };
router.use((req, res, next) => {
  if (req.path === "/detach" || !req.header("X-Reminder-Account")) return next();
  void identity(req, true).then(user => {
    if (user?.id !== req.header("X-Reminder-Account")) res.status(403).json({ error: "Account changed. Try again." });
    else next();
  }).catch(next);
});
router.get("/", route(async (req, res) => {
  const user = (await identity(req, true))!;
  res.json(await inAccount(user.id, c => settings(c, user.id)));
}));
router.patch("/", route(async (req, res) => {
  const user = (await identity(req, true))!;
  const data = UpdateRideRemindersBody.parse(req.body);
  if (data.enabled === undefined && data.garage_enabled === undefined && data.event_enabled === undefined) fail(400, "Choose a reminder preference.");
  res.json(await inAccount(user.id, async (c, state) => {
    if (data.enabled !== undefined && data.enabled !== state.enabled) {
      await c.query(`UPDATE ride_reminder_accounts SET enabled=$2,consent_key=$3,
        opted_in_at=CASE WHEN $2 THEN COALESCE(opted_in_at,clock_timestamp()) ELSE opted_in_at END WHERE owner_id=$1`,
      [user.id, data.enabled, randomUUID()]);
      await c.query(`UPDATE ride_reminder_deliveries d SET state='cancelled' FROM ride_reminder_campaigns p
        WHERE p.id=d.campaign_id AND p.owner_id=$1 AND p.kind IN ('inactivity','summer')
        AND d.state IN ('pending','retry')`, [user.id]);
    }
    if (data.garage_enabled !== undefined && data.garage_enabled !== state.garage_enabled) {
      await c.query("UPDATE ride_reminder_accounts SET garage_enabled=$2,garage_consent_key=$3 WHERE owner_id=$1",
        [user.id, data.garage_enabled, randomUUID()]);
      await cancelServiceAlerts(c, user.id);
    }
    if (data.event_enabled !== undefined && data.event_enabled !== state.event_enabled) {
      await c.query("UPDATE ride_reminder_accounts SET event_enabled=$2,event_consent_key=$3 WHERE owner_id=$1",
        [user.id, data.event_enabled, randomUUID()]);
      await c.query(`UPDATE ride_reminder_deliveries d SET state='cancelled' FROM ride_reminder_campaigns p
        WHERE p.id=d.campaign_id AND p.owner_id=$1 AND p.kind='event'
        AND d.state IN ('pending','retry')`, [user.id]);
    }
    return settings(c, user.id);
  }));
}));
router.put("/installation", route(async (req, res) => {
  const user = (await identity(req, true))!;
  const data = RegisterRideReminderInstallationBody.parse(req.body);
  let locale = "en-US";
  if (data.locale) {
    try { locale = Intl.getCanonicalLocales(data.locale)[0]; }
    catch { fail(400, "Choose a valid device language."); }
  }
  let timezone: string | null = null;
  if (data.timezone) {
    try { timezone = new Intl.DateTimeFormat("en", { timeZone: data.timezone }).resolvedOptions().timeZone; }
    catch { fail(400, "Choose a valid device time zone."); }
  }
  if (data.token && (!/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/.test(data.token) || data.platform === "web")) {
    fail(400, "A valid native Expo push token is required.");
  }
  if (data.notification_channel && data.platform !== "android") fail(400, "Only Android installations use notification channels.");
  await inAccount(user.id, async c => {
    // Proof protects a stable installation across account switches; knowledge of a token alone is insufficient.
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["reminder-installation:" + data.installation_id]);
    const existing = (await c.query("SELECT * FROM ride_reminder_installations WHERE id=$1 FOR UPDATE", [data.installation_id])).rows[0];
    if (existing && !validProof(data.installation_secret, existing.secret_hash)) fail(403, "Installation could not be verified.");
    const tokenOwner = data.token ? (await c.query("SELECT id FROM ride_reminder_installations WHERE token=$1 AND id<>$2", [data.token, data.installation_id])).rows[0] : null;
    if (tokenOwner) fail(409, "This push token is already registered to another installation.");
    if (existing && existing.owner_id !== user.id) fail(409, "Detach this installation before switching accounts.");
    await c.query(`INSERT INTO ride_reminder_installations(id,secret_hash,owner_id,token,platform,notification_channel,timezone,locale)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET token=EXCLUDED.token,platform=EXCLUDED.platform,
      notification_channel=EXCLUDED.notification_channel,timezone=EXCLUDED.timezone,locale=EXCLUDED.locale,updated_at=now()`,
    [data.installation_id, hashProof(data.installation_secret), user.id, data.token, data.platform, data.notification_channel ?? null, timezone, locale]);
  });
  res.json({ ok: true });
}));
router.post("/detach", route(async (req, res) => {
  const data = DetachRideReminderInstallationBody.parse(req.body);
  const found = (await pool.query("SELECT owner_id FROM ride_reminder_installations WHERE id=$1 AND secret_hash=$2",
    [data.installation_id, hashProof(data.installation_secret)])).rows[0];
  if (found) await inAccount(found.owner_id, async c => {
    await c.query("DELETE FROM ride_reminder_installations WHERE id=$1 AND secret_hash=$2",
      [data.installation_id, hashProof(data.installation_secret)]);
  });
  // This capability can only revoke itself; it never returns tokens, owner or preferences.
  res.json({ ok: true });
}));
router.post("/presence", route(async (req, res) => {
  const user = (await identity(req, true))!;
  const data = UpdateRideReminderPresenceBody.parse(req.body);
  await inAccount(user.id, async c => {
    const result = await c.query(`UPDATE ride_reminder_installations SET phase=$4,updated_at=now()
      WHERE id=$1 AND secret_hash=$2 AND owner_id=$3`,
    [data.installation_id, hashProof(data.installation_secret), user.id, data.phase]);
    if (!result.rowCount) fail(404, "Register this installation first.");
  });
  res.json({ ok: true });
}));
export default router;
