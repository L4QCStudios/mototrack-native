import { Router } from "express";
import { GetBillingConfigurationResponse, SyncBillingSubscriptionResponse } from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";
import { syncRevenueCat } from "../lib/revenuecat";
import { testBillingEnabled } from "../lib/billing-policy";
import { inAccount } from "../lib/ride-reminders/store";
import { readUsage } from "../lib/ride-allowance";

const router = Router();
router.get("/config", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  if (req.header("X-Billing-Account") !== user.id) {
    res.status(409).json({ error: "Account changed. Reopen the upgrade screen." }); return;
  }
  const key = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
  const enabled = testBillingEnabled() && !!key?.startsWith("test_");
  res.json(GetBillingConfigurationResponse.parse({
    user_id: user.id, mode: enabled ? "test" : "disabled", sdk_key: enabled ? key : null,
    entitlement_identifier: process.env.REVENUECAT_ENTITLEMENT_IDENTIFIER || "mototrack_pro",
  }));
});
router.post("/sync", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  if (req.header("X-Billing-Account") !== user.id) {
    res.status(409).json({ error: "Account changed. Reopen the upgrade screen." }); return;
  }
  if (req.body != null && (typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length)) {
    res.status(400).json({ error: "Subscription status is verified by the server, not supplied by the app." }); return;
  }
  // Intentionally no request body, customer ID, expiry or Pro flag accepted.
  await syncRevenueCat(user.id, true);
  res.json(SyncBillingSubscriptionResponse.parse(await inAccount(user.id, c => readUsage(c, user.id))));
});
export default router;
