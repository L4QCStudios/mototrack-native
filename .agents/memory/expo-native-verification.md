---
name: Expo native verification
description: Avoid concurrent platform bundle builds while a browser test is using Metro.
---

Request iOS and Android verification bundles sequentially, outside a running
browser recovery pass.

**Why:** Concurrent iOS, Android and web compilation forced Metro to terminate
with SIGKILL in this workspace; the same native bundles compiled when requested
one at a time. This was not evidence of an app import or permission bug.

**How to apply:** Finish browser testing before heavy native compilation. Use the
existing managed workflow, not a duplicate Metro process. Native JavaScript
compilation still does not prove native signing, map keys or physical tracking.
