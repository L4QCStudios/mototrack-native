import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Match the workspace and CI Node 24 line. This also satisfies pinned JSDOM's
// >=24 engine range without relying on a developer's older default runtime.
if (Number(process.versions.node.split(".")[0]) < 24) {
  console.error("Shared-control validation requires Node 24 or newer.");
  process.exit(2);
}

const cwd = fileURLToPath(new URL("../", import.meta.url));
for (const args of [
  ["install", "--frozen-lockfile"],
  ["--filter", "@workspace/mototrack-ui", "run", "test:native"],
]) {
  const result = spawnSync("pnpm", args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, CI: "true" },
  });
  if (result.error || result.status !== 0) {
    if (result.error) console.error("Could not execute the shared-control validation command.");
    // A terminated or unspawnable child must fail too, never silently pass.
    process.exit(result.status ?? 1);
  }
}
