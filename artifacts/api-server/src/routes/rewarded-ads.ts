import { Router } from "express";
import { GetRewardedAdsConfigResponse } from "@workspace/api-zod";

const router = Router();
// Deliberately not an environment/client flag. Activation needs a reviewed,
// supported native adapter, publisher configuration and consent implementation.
router.get("/config", (_req, res) => {
  res.json(GetRewardedAdsConfigResponse.parse({
    available: false, provider: "admob", reason: "native_integration_pending",
    message: "Ad-based extra rides are not available yet. Your five free monthly rides and any existing credits are unchanged.",
  }));
});
router.post("/", (_req, res) => {
  // Retired on EVERY environment, including production and old installed clients.
  res.status(410).json({ error: "Simulated rewards are disabled. Extra rides require a verified ad.", code: "SIMULATED_REWARDS_DISABLED" });
});
router.get("/admob/ssv", (_req, res) => {
  // Do not acknowledge a grant or call the prepared verifier while ads are off.
  res.status(503).json({ error: "Rewarded ads are not activated.", code: "REWARDED_ADS_UNAVAILABLE" });
});
export default router;
