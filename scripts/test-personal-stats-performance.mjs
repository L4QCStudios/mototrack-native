import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const out = path.resolve("generated-artifacts/stats-performance");
function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run("pnpm", ["--filter", "@workspace/api-server", "exec", "esbuild",
  "src/lib/personal-stats.performance.test.ts", "--bundle", "--platform=node", "--format=cjs",
  "--external:sharp", "--external:openai", "--external:pg", "--external:pino", "--external:pino-http",
  "--external:@clerk/express", "--external:@resvg/resvg-wasm", "--external:@replit/connectors-sdk",
  "--outfile=" + path.join(out, "stats.cjs")]);
run(process.execPath, ["--test", "--test-concurrency=1", path.join(out, "stats.cjs")], {
  ...process.env, NODE_ENV: "test", MOTOTRACK_TEST_ROOT: process.cwd(),
  NODE_PATH: path.resolve("artifacts/api-server/node_modules"),
});
