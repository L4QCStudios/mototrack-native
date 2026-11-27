import { normalizeEventDate } from './event-time';

export type EventFieldErrors = { title?: string; date?: string };

/** Never guess whether a slash date means month/day or day/month. */
export function eventFieldErrors(titleInput: string, dateInput: string): EventFieldErrors {
  const errors: EventFieldErrors = {};
  const title = titleInput.trim(), date = dateInput.trim();
  if (!title) errors.title = 'Enter a title for your group ride.';
  else if (title.length > 500) errors.title = 'Keep the title to 500 characters or fewer.';
  if (!date) errors.date = 'Choose a suggested date or enter YYYY-MM-DD.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.date = 'Use YYYY-MM-DD, for example 2027-06-01. Slash dates are not supported.';
  else {
    try { normalizeEventDate(date); }
    catch { errors.date = 'That calendar date does not exist. Check the year, month and day.'; }
  }
  return errors;
}
