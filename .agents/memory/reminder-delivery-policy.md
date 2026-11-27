---
name: Seasonal reminder delivery policy
description: Shared timezone and duplicate-avoidance tradeoffs for ride push reminders.
---
Use UTC for the shared seasonal calendar; keep inactivity as 252 elapsed hours. A summer kickoff also covers that current inactivity period rather than nagging again the next day.

**Why:** The user chose identical seasons for every rider rather than device-specific calendars. One consistent timezone prevents devices from disagreeing at month/day boundaries.

**How to apply:** Keep server scheduling, retry preflight, expiry and settings copy aligned. Do not infer a hemisphere or introduce per-rider seasons without a new request.

Prefer missing an uncertain push over sending duplicate encouragement. An external push provider cannot participate in a database transaction; a timeout or crash may happen after provider acceptance.

**Why:** The accepted requirements prioritize one campaign and at most one accepted dispatch per device. Retrying an ambiguous network outcome can violate that promise.

**How to apply:** Retry explicit non-acceptance only; never casually recycle uncertain claims or resend already accepted tickets. Native delivery, credentials and published scheduler activation must be reported separately from source-level verification.

Proof-based installation revocation must be independent of session authentication
in the client transport as well as on the server.

**Why:** A shared authenticated transport can fail before issuing the request
when a session expires, even though the destination accepts a revocation proof.
That also prevents a sign-out flow that correctly waits for device cleanup.

**How to apply:** Keep revocation narrowly capability-only, exclude stale session
credentials, retain a timeout, and exercise the actual client transport with a
rejecting token source when changing sign-out or notification cleanup.
