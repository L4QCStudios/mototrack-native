---
name: Metro context validation
description: Distinguishing provider failures and managed-workflow problems from stale Metro sessions.
---
After editing React context modules, reproduce a missing-provider error in a
fresh browser page against the current Metro workflow before changing provider
placement or authentication.

**Why:** A live-edited session reported missing usage context, while a fresh
session on the unchanged source passed navigation checks. The cause of the old
session's failure was not established.

**How to apply:** Preserve evidence of the original failure and check a clean
session. Do not assume hot reload explains a failure that also reproduces there.

An answering Expo endpoint does not prove the managed workflow owns its listener.

**Why:** A stale listener kept serving while the managed workflow waited at an
interactive alternate-port prompt. Its apparent running state was not readiness.

**How to apply:** Compare the workflow's expected port and logged listener owner.
Stop only a verified stale process belonging to this app, then restart the
existing managed workflow. Do not change ports or create a second server to
work around the stale listener.
