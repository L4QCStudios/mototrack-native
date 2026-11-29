import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { inAccount } from "./store";
import { isBlocked } from "../social/store";
import { notificationCopy } from "@workspace/i18n";
import { notificationText } from "./localization";

export type EventReminder = {
  id: string; created_by_id: string; title: string; timezone: string;
  starts_at: Date | null; reminder_day: string; occurrence_day: string; recipient_timezone: string; due_at: Date; expires_at: Date;
};

/** Calendar subtraction in the recipient PHONE zone, not 24 elapsed hours.
 * The event's own date stays the occurrence key, independent of phone travel.
 * Unknown legacy device zones are skipped until that installation reconnects.
 * A late RSVP/opt-in can receive the reminder that evening, but never after midnight. */
export async function dueEvents(c: PoolClient, owner: string, now: Date, timezone: string, eventId: string | null = null) {
  return (await c.query<EventReminder>(`SELECT e.id,e.created_by_id,e.title,e.timezone,e.starts_at,
      w.day::text AS reminder_day,
      COALESCE((e.starts_at AT TIME ZONE ez.name)::date,e.event_date)::text AS occurrence_day,
      z.name AS recipient_timezone,t.due_at,t.expires_at
    FROM events e JOIN event_rsvps r ON r.event_id=e.id
    JOIN pg_timezone_names ez ON ez.name=e.timezone
    JOIN pg_timezone_names z ON z.name=$4
    CROSS JOIN LATERAL (SELECT COALESCE((e.starts_at AT TIME ZONE z.name)::date,e.event_date) AS day) w
    CROSS JOIN LATERAL (SELECT ((w.day-1)+time '19:00') AT TIME ZONE z.name AS due_at,
      w.day::timestamp AT TIME ZONE z.name AS expires_at) t
    WHERE r.created_by_id=$1 AND ($3::text IS NULL OR e.id=$3)
      AND t.due_at<=$2 AND t.expires_at>$2
      AND (e.starts_at IS NULL OR e.starts_at>$2)`, [owner, now, eventId, timezone])).rows;
}

/** Called under the attendee's account lock. Serialize event edits/deletion and
 * RSVP withdrawal against the bounded provider request, and check blocks again. */
export async function currentEventReminder(c: PoolClient, owner: string, eventId: string, day: string, now: Date, timezone?: string | null) {
  if (!eventId || typeof eventId !== "string" || !timezone) return null;
  await c.query("SELECT id FROM events WHERE id=$1 FOR SHARE", [eventId]);
  await c.query("SELECT id FROM event_rsvps WHERE event_id=$1 AND created_by_id=$2 FOR SHARE", [eventId, owner]);
  const event = (await dueEvents(c, owner, now, timezone, eventId))[0];
  return event && event.occurrence_day === day && !await isBlocked(c, owner, event.created_by_id) ? event : null;
}

export function eventMessage(event: EventReminder, language = "en", locale = "en-US") {
  const time = event.starts_at ? new Intl.DateTimeFormat(locale, {
    timeZone: event.recipient_timezone, hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(event.starts_at) : "";
  return notificationText(language, time ? notificationCopy.eventTimed : notificationCopy.eventUntimed,
    { title: event.title.slice(0, 120), time });
}

export async function planEvents(owner: string, now: Date) {
  await inAccount(owner, async (c, account) => {
    if (!account.event_enabled) return;
    const devices = (await c.query("SELECT * FROM ride_reminder_installations WHERE owner_id=$1", [owner])).rows;
    if (devices.some(d => d.phase === "recording" || d.phase === "paused")) return;
    for (const device of devices.filter(d => d.token && d.timezone)) for (const event of await dueEvents(c, owner, now, device.timezone)) {
      if (await isBlocked(c, owner, event.created_by_id)) continue;
      // One campaign per event's local date. Same-evening edits update unsent
      // content, not accepted sends; a rescheduled day gets its own reminder.
      const campaign = (await c.query(`INSERT INTO ride_reminder_campaigns
        (id,owner_id,kind,event_id,campaign_key,period_key,consent_key,message,created_at,expires_at)
        VALUES($1,$2,'event',$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT(owner_id,campaign_key) DO UPDATE SET consent_key=EXCLUDED.consent_key,
          message=EXCLUDED.message,expires_at=GREATEST(ride_reminder_campaigns.expires_at,EXCLUDED.expires_at) RETURNING id`,
      [randomUUID(), owner, event.id, `event:${event.id}:${event.occurrence_day}`, event.occurrence_day,
        account.event_consent_key, eventMessage(event), now, event.expires_at])).rows[0];
        await c.query(`INSERT INTO ride_reminder_deliveries(id,campaign_id,installation_id,token,next_attempt_at)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT(campaign_id,installation_id) DO UPDATE
          SET state='pending',token=EXCLUDED.token,next_attempt_at=EXCLUDED.next_attempt_at
          WHERE ride_reminder_deliveries.state='cancelled'`,
        [randomUUID(), campaign.id, device.id, device.token, now]);
    }
  });
}
