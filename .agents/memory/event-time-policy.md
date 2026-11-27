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
