import { pool } from "@workspace/db";
import { logger } from "./lib/logger";
import { recoverRewardCallbacks, rewardRecoveryHealth } from "./lib/rewarded-ads/recovery";

// Finite, server-only scheduler entry. No ad activation, startup DDL, HTTP admin
// route or raw error/query logging. --health is strictly read-only.
try {
  if (!process.argv.includes("--health")) {
    logger.info(await recoverRewardCallbacks(), "Reward recovery run finished; public ads remain disabled");
  }
  const health = await rewardRecoveryHealth();
  logger.info(health, "Reward recovery health");
  if (Object.values(health.alerts).some(Boolean)) process.exitCode = 2;
} catch {
  logger.error("Reward recovery failed. Check database and provider availability; callback details were not logged.");
  process.exitCode = 1;
} finally { await pool.end(); }
