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

New events and rescheduling must reject dates before today in the meeting
timezone, with immediate field feedback as well as a server-side guard.
Unrelated edits to historical events should remain possible.

**Why:** The user explicitly asked that past dates be flagged. A phone's travel
timezone must not change whether the meeting date is in the past.

**How to apply:** Compare local calendar days in the event zone, not UTC
timestamps. Keep today valid and retain the existing DST ambiguity rules.

A timezone obtained from a replacement meeting pin is a visible suggestion,
not permission to change an existing event's timezone or scheduled interval.

**Why:** Hosts can plan remote meetings across timezone borders; moving a pin
must not silently reinterpret the schedule riders already agreed to.

**How to apply:** Keep location-only edits separate from rescheduling. Show the
point's suggested zone and the retained schedule zone before confirmation.
