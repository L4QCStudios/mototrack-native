import { fail } from "./store";
import type { Row } from "../redline-models";
export function validateEventWindow(next: Row, previous: Row = {}) {
  const event = { ...previous, ...next };
  if (!!event.starts_at !== !!event.ends_at) fail(400, "Set both the event start and end.");
  if (event.starts_at && event.ends_at && +new Date(event.ends_at) <= +new Date(event.starts_at))
    fail(400, "The event end must follow its start.");
  if (event.timezone) try { new Intl.DateTimeFormat("en", { timeZone: event.timezone }).format(); }
  catch { fail(400, "Choose a valid event timezone."); }
}

/** Reject past dates for new/rescheduled events, not unrelated historical edits. */
export function validateFutureEvent(next: Row, previous: Row = {}, now = new Date()) {
  if (previous.id && !["event_date", "timezone", "starts_at"].some(key => key in next && next[key] !== previous[key])) return;
  const event = { ...previous, ...next };
  const formatter = new Intl.DateTimeFormat("en", {
    timeZone: event.timezone || "UTC", calendar: "gregory", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const date = event.event_date instanceof Date ? event.event_date.toISOString().slice(0, 10) : event.event_date;
  if (date < today) fail(400, "That date has already passed. Choose today or a future date.");
}
