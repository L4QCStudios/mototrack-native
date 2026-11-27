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
