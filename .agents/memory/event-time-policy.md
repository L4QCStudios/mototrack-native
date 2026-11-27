---
name: Event time policy
description: Why event forms reject ambiguous daylight-saving times instead of guessing.
---

Do not silently choose the earlier or later occurrence of a repeated event
time. Reject it with a clear explanation unless the user can explicitly choose
an offset; reject nonexistent times too.

**Why:** The event form has no offset selector. Guessing can move a planned ride
by an hour and associate the wrong recorded rides with its event.

**How to apply:** Preserve this conservative behavior when changing event forms.
An explicit disambiguation control can support repeated times later; device or
viewer timezone must never determine the event's actual interval.

Suggested event dates must use the selected event zone's current calendar day
and add calendar days, not format the current instant as a UTC date or add fixed
24-hour durations. Keep date entry explicitly year-month-day; do not guess a
slash-formatted date.

**Why:** The form's UTC-based suggestions could offer tomorrow while the rider
was still on the previous local day. Its combined title/date error also made an
unsupported date format look like the title had not been entered.

**How to apply:** Reuse the calendar-date validation when changing event forms,
keep format and missing-field errors distinct, and preserve required DST
disambiguation rather than making date entry more permissive by guessing.
