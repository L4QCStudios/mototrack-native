import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { calendar, chooseMessage, due } from "./policy";
import { inAccount } from "./store";
import { silentPushOptions } from "./push-policy";
import { planGarage } from "./garage-planner";
import { garageMileage } from "../garage";
import { currentEventReminder, eventMessage, planEvents } from "./event-planner";
import { formattingLocale, notificationCopy, resolveLanguage } from "@workspace/i18n";
import { eventNotificationTitle, garageNotification, notificationText } from "./localization";

export type Ticket = { status: "ok"; id: string } | { status: "error"; details?: { error?: string } };
export type PushMessage = {
  to: string; title: string; body: string; sound: null; channelId: string; expiration: number;
  data: { kind: string; owner_id: string; route: string }; collapseId: string;
};
export interface PushTransport {
  send(message: PushMessage): Promise<Ticket>;
  receipts(ids: string[]): Promise<Record<string, Ticket>>;
}
class PushRequestError extends Error {
  constructor(public retryable: boolean) { super("Push request was not accepted"); }
}
const safeError = (code?: string) => (code || "ProviderError").replace(/[^A-Za-z]/g, "").slice(0, 60);
async function expoRequest(path: string, body: unknown) {
  const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json",
      ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  // A timeout/5xx can be an accepted request with a lost response. Never blindly resend it.
  if (!response.ok) throw new PushRequestError(response.status === 429);
  return await response.json() as { data?: any; errors?: unknown[] };
}
export const expoTransport: PushTransport = {
  async send(message) {
    const result = await expoRequest("send", message);
    const ticket = Array.isArray(result.data) ? result.data[0] : result.data;
    if (!ticket || !["ok", "error"].includes(ticket.status) || ticket.status === "ok" && !ticket.id) {
      throw new Error("Uncertain push acceptance");
    }
    return ticket;
  },
  async receipts(ids) {
    const result = await expoRequest("getReceipts", { ids });
    if (!result.data || typeof result.data !== "object") throw new Error("Receipt lookup unavailable");
    return result.data;
  },
};
export type DispatcherOptions = { now?: () => Date; transport?: PushTransport; onlyOwners?: string[]; limit?: number };

async function plan(owner: string, now: Date) {
  await inAccount(owner, async (c, account) => {
    const date = calendar(now);
    if (!account.enabled || date.winter) return;
    const devices = (await c.query("SELECT * FROM ride_reminder_installations WHERE owner_id=$1", [owner])).rows;
    if (devices.some(d => d.phase === "recording" || d.phase === "paused")) return;
    const targets = devices.filter(d => d.token);
    if (!targets.length) return;
    const kind = date.kickoff ? "summer" : "inactivity";
    let previous: { id: string; created_at: Date } | undefined;
    if (kind === "inactivity") {
      if (!due(now, account.last_saved_at ?? account.opted_in_at)) return;
      // Anchor recurrence to the most recent planned encouragement, not elapsed
      // buckets: a delayed/winter run must not trigger another nudge days later.
      previous = (await c.query<{ id: string; created_at: Date }>(`SELECT id,created_at FROM ride_reminder_campaigns
        WHERE owner_id=$1 AND period_key=$2 AND kind IN ('inactivity','summer')
        ORDER BY created_at DESC,id DESC LIMIT 1`, [owner, account.period_key])).rows[0];
      if (previous && !due(now, previous.created_at)) return;
    }
    const key = kind === "summer" ? `summer:${now.getUTCFullYear()}` : `inactivity:${account.period_key}:${previous?.id ?? "initial"}`;
    const existing = await c.query("SELECT 1 FROM ride_reminder_campaigns WHERE owner_id=$1 AND campaign_key=$2", [owner, key]);
    if (existing.rowCount) return;
    const chosen = chooseMessage(kind, kind === "summer" ? account.last_summer_message : account.last_inactivity_message);
    const id = randomUUID();
    await c.query(`INSERT INTO ride_reminder_campaigns
      (id,owner_id,kind,campaign_key,period_key,consent_key,message,created_at,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, owner, kind, key, account.period_key, account.consent_key, chosen.message, now, new Date(date.dayEnd)]);
    await c.query(`UPDATE ride_reminder_accounts SET ${kind === "summer" ? "last_summer_message" : "last_inactivity_message"}=$2 WHERE owner_id=$1`, [owner, chosen.index]);
    if (kind === "summer") {
      await c.query(`UPDATE ride_reminder_deliveries d SET state='cancelled'
        FROM ride_reminder_campaigns p WHERE p.id=d.campaign_id AND p.owner_id=$1
        AND p.kind='inactivity' AND d.state IN ('pending','retry')`, [owner]);
    }
    for (const device of targets) {
      await c.query(`INSERT INTO ride_reminder_deliveries(id,campaign_id,installation_id,token,next_attempt_at)
        VALUES($1,$2,$3,$4,$5)`, [randomUUID(), id, device.id, device.token, now]);
    }
  });
}

async function dispatch(id: string, owner: string, options: Required<Pick<DispatcherOptions, "now" | "transport">>) {
  // Commit the claim BEFORE the network side effect. A crashed/uncertain claim is never resent.
  const claim = await pool.query(`UPDATE ride_reminder_deliveries SET state='dispatching'
    WHERE id=$1 AND state IN ('pending','retry') AND next_attempt_at<=$2 RETURNING id`, [id, options.now()]);
  if (!claim.rowCount) return;
  await inAccount(owner, async (c, account) => {
    const now = options.now();
    const date = calendar(now);
    const row = (await c.query(`SELECT d.*,p.kind,p.motorcycle_id,p.event_id,p.period_key,p.consent_key,p.message,p.expires_at,p.owner_id
      FROM ride_reminder_deliveries d JOIN ride_reminder_campaigns p ON p.id=d.campaign_id WHERE d.id=$1`, [id])).rows[0];
    const device = (await c.query("SELECT * FROM ride_reminder_installations WHERE id=$1 AND owner_id=$2", [row.installation_id, owner])).rows[0];
    const service = row.kind === "oil" || row.kind === "tire" ? row.kind as "oil" | "tire" : null;
    const event = row.kind === "event"
      ? await currentEventReminder(c, owner, row.event_id, row.period_key, now, device?.timezone) : null;
    const invalidEvent = row.kind === "event" && (!account.event_enabled || account.event_consent_key !== row.consent_key || !event);
    let invalidService = false;
    if (service) {
      // Also serialize legacy/admin bike edits and deletion against the bounded send.
      await c.query("SELECT id FROM motorcycles WHERE id=$1 AND created_by_id=$2 FOR SHARE", [row.motorcycle_id, owner]);
      const bike = (await garageMileage(c, owner)).find(b => b.id === row.motorcycle_id);
      invalidService = !account.garage_enabled || account.garage_consent_key !== row.consent_key
        || !bike || !bike[service].due || bike[service].cycle !== row.period_key;
    }
    const invalid = now >= row.expires_at || !device || device.token !== row.token || (row.kind === "event" ? invalidEvent : service ? invalidService :
      !account.enabled || account.consent_key !== row.consent_key || date.winter
      || row.kind === "summer" && !date.kickoff
      || row.kind === "inactivity" && (date.kickoff || row.period_key !== account.period_key || !due(now, account.last_saved_at ?? account.opted_in_at)));
    if (invalid) { await c.query("UPDATE ride_reminder_deliveries SET state='cancelled' WHERE id=$1", [id]); return; }
    const busy = await c.query("SELECT 1 FROM ride_reminder_installations WHERE owner_id=$1 AND phase IN ('recording','paused')", [owner]);
    if (busy.rowCount) {
      await c.query("UPDATE ride_reminder_deliveries SET state='pending',next_attempt_at=$2 WHERE id=$1", [id, new Date(now.getTime() + 900000)]);
      return;
    }
    const attempts = row.attempts + 1;
    await c.query("UPDATE ride_reminder_deliveries SET attempts=$2 WHERE id=$1", [id, attempts]);
    let retry = false;
    let error = "UnknownAcceptance";
    try {
      const preference = (await c.query("SELECT language FROM redline_users WHERE id=$1", [owner])).rows[0]?.language;
      const language = preference && preference !== "auto" ? preference : device.locale || "en-US";
      const title = event ? notificationCopy.eventTitle : service ? notificationCopy.garageTitle :
        row.kind === "summer" ? notificationCopy.summerTitle : notificationCopy.inactivityTitle;
      const timeLocale = formattingLocale(resolveLanguage([language]), new Intl.Locale(device.locale || language).region);
      const body = event ? eventMessage(event, language, timeLocale) :
        service ? garageNotification(service, row.message, language) : notificationText(language, row.message);
      // Same user lock serializes opt-out, save, presence, detach and this bounded request.
      const ticket = await options.transport.send({
        to: row.token, title: event ? eventNotificationTitle(language, timeLocale) : notificationText(language, title),
        body, ...silentPushOptions(device),
        expiration: Math.floor(Math.min(event?.expires_at.getTime() ?? row.expires_at.getTime(), event || service ? now.getTime() + 3600000 : Math.min(date.dayEnd, now.getTime() + 3600000)) / 1000),
        collapseId: row.campaign_id,
        data: { kind: event ? "event-reminder" : service ? "garage-service" : "ride-reminder", owner_id: owner, route: event ? `/events/${event.id}` : service ? "/garage" : "/record" },
      });
      if (ticket.status === "ok") {
        await c.query(`UPDATE ride_reminder_deliveries SET state='accepted',ticket_id=$2,dispatched_at=$3,next_attempt_at=$4
          WHERE id=$1`, [id, ticket.id, now, new Date(now.getTime() + 900000)]);
        return;
      }
      error = safeError(ticket.details?.error);
      if (error === "DeviceNotRegistered") await c.query("UPDATE ride_reminder_installations SET token=NULL WHERE id=$1 AND token=$2 AND owner_id=$3", [device.id, row.token, owner]);
      retry = error === "MessageRateExceeded";
    } catch (failure) {
      retry = failure instanceof PushRequestError && failure.retryable;
      error = retry ? "RateLimited" : "UnknownAcceptance";
    }
    const state = retry && attempts < 3 ? "retry" : error === "UnknownAcceptance" ? "unknown" : "failed";
    await c.query("UPDATE ride_reminder_deliveries SET state=$2,error_code=$3,next_attempt_at=$4 WHERE id=$1",
      [id, state, error, new Date(now.getTime() + 60000 * 2 ** attempts)]);
  });
}

async function checkReceipts(options: Required<Pick<DispatcherOptions, "now" | "transport">>, owners?: string[]) {
  const now = options.now();
  const rows = (await pool.query(`SELECT d.*,p.owner_id FROM ride_reminder_deliveries d
    JOIN ride_reminder_campaigns p ON p.id=d.campaign_id WHERE d.state='accepted' AND d.next_attempt_at<=$1
    AND ($2::text[] IS NULL OR p.owner_id=ANY($2)) ORDER BY d.next_attempt_at LIMIT 100`, [now, owners ?? null])).rows;
  if (!rows.length) return;
  let receipts: Record<string, Ticket> = {};
  try { receipts = await options.transport.receipts(rows.map(r => r.ticket_id)); } catch { /* Retry receipt lookup, never the already accepted send. */ }
  for (const row of rows) await inAccount(row.owner_id, async c => {
    const receipt = receipts[row.ticket_id];
    const exhausted = row.receipt_checks >= 9 || now.getTime() - row.dispatched_at.getTime() >= 23 * 3600000;
    const state = receipt ? receipt.status === "ok" ? "delivered" : "receipt_error" : exhausted ? "receipt_unknown" : "accepted";
    const error = receipt?.status === "error" ? safeError(receipt.details?.error) : null;
    if (error === "DeviceNotRegistered") await c.query("UPDATE ride_reminder_installations SET token=NULL WHERE id=$1 AND owner_id=$2 AND token=$3",
      [row.installation_id, row.owner_id, row.token]);
    await c.query(`UPDATE ride_reminder_deliveries SET state=$2,error_code=$3,receipt_checks=receipt_checks+1,next_attempt_at=$4
      WHERE id=$1 AND state='accepted'`, [row.id, state, error, new Date(now.getTime() + 900000)]);
  });
}

export async function runReminders(options: DispatcherOptions = {}) {
  const runtime = { now: options.now ?? (() => new Date()), transport: options.transport ?? expoTransport };
  const limit = Math.max(1, Math.min(options.limit ?? 500, 5000));
   const owners = (await pool.query(`SELECT owner_id FROM ride_reminder_accounts WHERE (enabled=true OR garage_enabled=true OR event_enabled=true)
    AND ($1::text[] IS NULL OR owner_id=ANY($1)) ORDER BY owner_id`, [options.onlyOwners ?? null])).rows;
  for (const account of owners) {
    await plan(account.owner_id, runtime.now());
    await planGarage(account.owner_id, runtime.now());
    await planEvents(account.owner_id, runtime.now());
  }
  const pending = (await pool.query(`SELECT d.id,p.owner_id FROM ride_reminder_deliveries d
    JOIN ride_reminder_campaigns p ON p.id=d.campaign_id
    WHERE d.state IN ('pending','retry') AND d.next_attempt_at<=$1
    AND ($2::text[] IS NULL OR p.owner_id=ANY($2)) ORDER BY d.next_attempt_at LIMIT $3`,
  [runtime.now(), options.onlyOwners ?? null, limit])).rows;
  for (const row of pending) await dispatch(row.id, row.owner_id, runtime);
  await checkReceipts(runtime, options.onlyOwners);
  return { accountsEvaluated: owners.length, deliveriesEvaluated: pending.length };
}
