---
name: Expo native verification
description: Isolate native compilation from browser testing and memory-intensive scans.
---

Request iOS and Android verification bundles sequentially, outside a running
browser recovery pass.

**Why:** Concurrent iOS, Android and web compilation forced Metro to terminate
with SIGKILL in this workspace; the same native bundles compiled when requested
one at a time. This was not evidence of an app import or permission bug.

**How to apply:** Finish browser testing before heavy native compilation. Use the
existing managed workflow, not a duplicate Metro process. Native JavaScript
compilation still does not prove native signing, map keys or physical tracking.

If browser checks must resume after native compilation, restart the managed Expo
workflow first to discard the native graphs, and keep heavy security scans separate.

**Why:** Even sequential native bundles left the development server vulnerable to
SIGKILL when web testing and scanning resumed. Successful native compilation is
not evidence that retaining all platform graphs is safe under combined audit load.

**How to apply:** Prefer browser checks first and native checks last. If the order
must change, restart between those phases rather than repeating passed native builds
or starting another Metro process.

If tools disconnect or workflows disappear during otherwise small checks,
inspect workspace memory and abandoned browser-test recordings before changing
application imports or dependencies.

**Why:** An orphaned recorder from an older browser session retained gigabytes of
memory; starting another browser coincided with a workspace OOM and stopped
services. Source checks had passed.

**How to apply:** Distinguish old orphaned test recorders from the current test's
recorder. Stop only confirmed abandoned recording processes, not the desktop
service or an active capture. Keep compiler-heavy checks separate from browser
tests.
