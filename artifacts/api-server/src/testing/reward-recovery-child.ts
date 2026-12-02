// Isolated-process fixture helper. Never imported by application entrypoints.
import { createPublicKey } from "node:crypto";
import { pool } from "@workspace/db";
import { intakeRewardCallback, recoverRewardCallbacks } from "../lib/rewarded-ads/recovery";
import { processAdMobCallback } from "../lib/rewarded-ads/store";
if (process.env.NODE_ENV !== "test") throw new Error("Test-only worker");
try {
  let text = "";
  for await (const chunk of process.stdin) {
    text += chunk;
    if (text.length > 16_384) throw new Error("Fixture input too large");
  }
  const input = JSON.parse(text);
  const keys = { get: async () => createPublicKey(input.pem) };
  if (input.mode === "intake") {
    process.stdout.write(JSON.stringify(await intakeRewardCallback(input.raw)));
  } else if (input.mode === "crash-after-grant") {
    await processAdMobCallback(input.raw, keys);
    process.exit(73); // Grant committed; inbox ACK deliberately never happened.
  } else if (input.mode === "recover") {
    process.stdout.write(JSON.stringify(await recoverRewardCallbacks({ keys })));
  } else throw new Error("Unknown fixture mode");
} catch {
  process.stderr.write("Isolated reward fixture failed; no callback details logged.");
  process.exitCode = 1;
} finally { await pool.end(); }
