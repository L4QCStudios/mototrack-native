---
name: Mutation failure verification
description: Distinguishing a failed request from an already-committed write during form tests.
---
Do not infer that a mutation failed or that nothing was saved solely because a
browser interception reports an aborted request.

**Why:** A preview test reported an abort while the server created the event and
the form correctly closed on success. No automatic transport retry was found.
A separate failure before dispatch preserved the draft and made no server write.

**How to apply:** Check both the UI outcome and fixture-owned server records when
testing failed saves. Distinguish deterministic pre-dispatch failure from an
ambiguous in-flight failure; do not retry or delete unrelated records based on
an interception counter alone.

For privacy writes, an uncertain response is not proof that the old audience
remains saved. Require a fresh authoritative read before presenting the
audience as confirmed or accepting another privacy change; never automatically
retry a potentially committed audience mutation.

**Why:** A server can commit a change to Public before its response is lost.
Showing the previous Crew selection as confirmed would give a false assurance
that unrelated riders cannot access the ride.

**How to apply:** For access-changing settings, show an unconfirmed state after
an uncertain write and require a successful read before the next change.

Privacy preconditions must use the audience revision the rider actually saw,
not a newer revision silently taken from a background cache.

**Why:** Combining an old selection with a fresh cached revision would authorize
the very overwrite that optimistic concurrency is intended to prevent. Comparing
only the audience string also misses a change away and back to the same audience.

**How to apply:** Advance an opaque audience revision for every effective audience
change, including automatic safety restrictions. After a stale-write conflict,
require an authoritative read and another explicit choice; never rebase and retry
the old intent automatically. New write paths must preserve this rule.
