---
name: Metro context validation
description: Distinguishing persistent provider failures from stale live-edited browser sessions.
---
After editing React context modules, reproduce a missing-provider error in a
fresh browser page against the current Metro workflow before changing provider
placement or authentication.

**Why:** A live-edited session reported missing usage context, while a fresh
session on the unchanged source passed navigation checks. The cause of the old
session's failure was not established.

**How to apply:** Preserve evidence of the original failure and check a clean
session. Do not assume hot reload explains a failure that also reproduces there.
