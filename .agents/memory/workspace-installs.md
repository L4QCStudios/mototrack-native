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
