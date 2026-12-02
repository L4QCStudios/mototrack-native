---
name: Validation startup isolation
description: Registration and cleanup can alter the default Run workflow; keep CI separate from app launch.
---
Do not assume validation metadata excludes a command from runtime startup.

**Why:** With no manually defined workflows, registering a validation generated
a default Project workflow that invoked the test command even though the check
was marked as a validation. Clearing the last check also removed the previous
Run-button setting. The intended controls gate must not run during app launch.

**How to apply:** Inspect startup references and the configuration diff after
registering or clearing validations. Preserve the existing Run-button setting
and managed artifact services. Prefer a separate repository CI job and root
check command if registration would couple tests to startup; do not replace
artifact-owned workflows to work around this behavior. Verify assertion failure
propagation separately from app/store release-readiness evidence.
