import { pool } from "@workspace/db";
import { runReminders } from "./lib/ride-reminders/dispatcher";
import { logger } from "./lib/logger";

// Finite process for an independent scheduler. Never called by app startup or HTTP requests.
try {
  if (process.env.RIDE_REMINDERS_DISPATCH_ENABLED !== "true") {
    logger.info("Ride, Garage and event reminder dispatch is disabled. No push requests were made.");
  } else {
    logger.info(await runReminders(), "Ride, Garage and event reminder run finished");
  }
} catch {
  // Provider errors and payloads can contain tokens; do not print raw exceptions.
  logger.error("Ride, Garage and event reminder worker failed. Check scheduler/database configuration.");
  process.exitCode = 1;
} finally { await pool.end(); }
