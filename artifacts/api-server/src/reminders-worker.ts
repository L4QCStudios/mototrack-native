import { pool } from "@workspace/db";
import { runReminders } from "./lib/ride-reminders/dispatcher";

// Finite process for an independent scheduler. Never called by app startup or HTTP requests.
try {
  if (process.env.RIDE_REMINDERS_DISPATCH_ENABLED !== "true") {
    console.log("Ride reminder dispatch is disabled. No push requests were made.");
  } else {
    console.log("Ride reminder run finished", await runReminders());
  }
} catch {
  // Provider errors and payloads can contain tokens; do not print raw exceptions.
  console.error("Ride reminder worker failed. Check scheduler/database configuration.");
  process.exitCode = 1;
} finally { await pool.end(); }
