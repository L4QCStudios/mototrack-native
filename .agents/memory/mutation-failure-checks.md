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
