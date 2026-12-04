const calendarFields = (date: Date) => [
  date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(),
  date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(),
];

function zoneFormatter(timeZone: string) {
  try {
    return new Intl.DateTimeFormat('en-GB-u-nu-latn', {
      timeZone, calendar: 'gregory', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
  } catch { throw new Error('Choose a valid IANA time zone, such as America/Denver.'); }
}

/** Resolve a wall-clock time in the selected zone, never the device's zone.
 * Reject DST gaps and repeated times: this form has no offset-choice control. */
function wallClockISO(date: string, time: string, formatter: Intl.DateTimeFormat): string | null {
  if (!time) return null;
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time))
    throw new Error('Use 24-hour times like 08:30 and 13:00 for the ride window.');
  const wall = new Date(`${date}T${time.padStart(5, '0')}:00.000Z`);
  const desired = calendarFields(wall);
  const localFields = (timestamp: number) => {
    const parts = formatter.formatToParts(new Date(timestamp));
    return ['year', 'month', 'day', 'hour', 'minute', 'second']
      .map(type => Number(parts.find(part => part.type === type)?.value));
  };
  const offsets = new Set<number>();
  // Sample both sides of nearby clock changes, including non-hour offsets.
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = wall.getTime() + hours * 3600000;
    const fields = localFields(sample);
    const localAsUTC = new Date(0);
    localAsUTC.setUTCFullYear(fields[0], fields[1] - 1, fields[2]);
    localAsUTC.setUTCHours(fields[3], fields[4], fields[5], 0);
    offsets.add(localAsUTC.getTime() - sample);
  }
  const candidates = [...offsets].map(offset => wall.getTime() - offset)
    .filter(candidate => localFields(candidate).every((value, index) => value === desired[index]));
  if (!candidates.length) throw new Error('That time does not exist in this time zone because the clocks change. Choose another time.');
  if (candidates.length > 1) throw new Error('That time occurs twice in this time zone because the clocks change. Choose a time outside the repeated hour.');
  return new Date(candidates[0]).toISOString();
}

export function normalizeEventDate(dateInput: string) {
  const date = dateInput.trim();
  const day = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number(date.slice(0, 4)) ||
      Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date)
    throw new Error('Choose a valid calendar date.');
  return date;
}

/** Calendar-day suggestions in the event's zone, not UTC or fixed 24-hour hops. */
export function suggestedEventDates(timezone: string, now = new Date()) {
  const parts = zoneFormatter(timezone).formatToParts(now);
  const part = (name: string) => parts.find(p => p.type === name)!.value;
  const today = new Date(`${part('year').padStart(4, '0')}-${part('month')}-${part('day')}T12:00:00.000Z`);
  return [0, 1, 2, 5, 6, 7].map(offset => {
    const day = new Date(today);
    day.setUTCDate(today.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  });
}

export function eventWindowFromForm(dateInput: string, startInput: string, endInput: string, zoneInput: string) {
  const date = normalizeEventDate(dateInput), start = startInput.trim(), end = endInput.trim(), timezone = zoneInput.trim();
  const formatter = zoneFormatter(timezone);
  if (!!start !== !!end) throw new Error('Set both the event start and end.');
  const starts_at = wallClockISO(date, start, formatter), ends_at = wallClockISO(date, end, formatter);
  if (starts_at && ends_at && ends_at <= starts_at) throw new Error('The ride window must end after it starts.');
  return { starts_at, ends_at, timezone };
}

/** Display in the event's zone, even when the viewer travels or lives elsewhere. */
export function formatEventTime(iso: string, timezone: string, locale?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(new Date(iso));
  } catch { return 'Event time unavailable'; }
}
