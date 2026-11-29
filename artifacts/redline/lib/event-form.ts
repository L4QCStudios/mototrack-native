import { normalizeEventDate, suggestedEventDates } from './event-time';

export type EventFieldErrors = { title?: string; date?: string };

/** Never guess whether a slash date means month/day or day/month. */
export function eventFieldErrors(titleInput: string, dateInput: string, timezone = 'UTC', now = new Date()): EventFieldErrors {
  const errors: EventFieldErrors = {};
  const title = titleInput.trim(), date = dateInput.trim();
  if (!title) errors.title = 'Enter a title for your group ride.';
  else if (title.length > 500) errors.title = 'Keep the title to 500 characters or fewer.';
  if (!date) errors.date = 'Choose a suggested date or enter YYYY-MM-DD.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.date = 'Use YYYY-MM-DD, for example 2027-06-01. Slash dates are not supported.';
  else {
    try { normalizeEventDate(date); }
    catch { errors.date = 'That calendar date does not exist. Check the year, month and day.'; }
    if (!errors.date) {
      // Calendar days belong to the meeting timezone, not the phone or UTC.
      // Invalid zones are explained by the existing ride-window validation.
      try {
        if (date < suggestedEventDates(timezone, now)[0])
          errors.date = 'That date has already passed. Choose today or a future date.';
      } catch { /* Do not mislabel an invalid timezone as an invalid date. */ }
    }
  }
  return errors;
}
