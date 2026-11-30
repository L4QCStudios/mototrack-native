import { Router } from "express";
import { pool } from "@workspace/db";
import { GetPersonalStatsResponse } from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";
import { personalStats } from "../lib/personal-stats";

const router = Router();
router.get("/", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  // No caller-supplied account selector and no shared/social visibility rules.
  res.json(GetPersonalStatsResponse.parse(await personalStats(pool, user.id)));
});
export default router;
