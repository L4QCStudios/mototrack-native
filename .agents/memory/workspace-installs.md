---
name: Workspace peer links after native installs
description: Recovering stale workspace dependency links after a package-scoped Expo install.
---
After a package-scoped Expo dependency install, an existing workspace dependency
can have a dangling peer-qualified link even though its manifest is unchanged.
Run the workspace-root `pnpm install --frozen-lockfile` before changing versions
or manually repairing links.

**Why:** A native-module install left database dependencies unresolved in runtime
tests; the root frozen install restored them without a dependency version change.

**How to apply:** Use this when runtime resolution fails after a scoped install
but declared dependencies are present. Confirm the actual missing link first.

SDK-recommended Expo patch versions can be newer than the workspace's package
release-age policy allows. Check published-version metadata and use an allowed
previous patch in the same SDK-compatible release line instead of bypassing the
release-age gate or upgrading the SDK.

**Why:** Expo's recommended patches included same-day releases that the package
policy intentionally rejected.

**How to apply:** Preserve package firewall and release-age settings; verify the
chosen compatible patch with type checks and a native JavaScript export.
