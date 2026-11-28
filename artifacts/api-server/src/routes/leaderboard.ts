import { Router, type Request, type Response, type NextFunction } from "express";
import { pool } from "@workspace/db";
import { GetLeaderboardResponse, UpdateLeaderboardPreferenceBody, UpdateLeaderboardPreferenceResponse } from "@workspace/api-zod";
import { z } from "zod/v4";
import { identity } from "../lib/redline-identity";
import { leaderboardMembership, usageRankings } from "../lib/leaderboard/rankings";
import { processLeaderboardJobs } from "../lib/leaderboard/proofs";

const router = Router();
const route = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
async function owner(req: Request) {
  const user = (await identity(req, true))!;
  const expected = req.header("X-Leaderboard-Account");
  if (expected && expected !== user.id) throw Object.assign(new Error("Your account changed. Please try again."), { status: 403 });
  return user.id;
}
router.get("/", route(async (req, res) => {
  const uid = await owner(req);
  const params = z.object({ category: z.enum(["rides", "events"]).default("rides"), period: z.enum(["month", "all"]).default("month") }).parse(req.query);
  await processLeaderboardJobs();
  const [membership, rankings, pending] = await Promise.all([
    leaderboardMembership(uid), usageRankings(uid, params.category, params.period),
    pool.query("SELECT 1 FROM leaderboard_event_jobs j JOIN events e ON e.id=j.event_id WHERE e.created_by_id=$1 LIMIT 1", [uid]),
  ]);
  res.json(GetLeaderboardResponse.parse({ ...params, membership, ...rankings, pending_verification: !!pending.rowCount }));
}));
router.patch("/", route(async (req, res) => {
  const uid = await owner(req), data = UpdateLeaderboardPreferenceBody.parse(req.body);
  const membership = await leaderboardMembership(uid);
  if (data.opt_in && membership.eligibility !== "ready")
    throw Object.assign(new Error(membership.eligibility === "age_required" ? "Set your date of birth in Privacy before joining." : "Public leaderboards are available to adults only."), { status: 403 });
  await pool.query(`INSERT INTO leaderboard_members(owner_id,opt_in) VALUES($1,$2)
    ON CONFLICT(owner_id) DO UPDATE SET opt_in=EXCLUDED.opt_in,updated_at=now()`, [uid, data.opt_in]);
  if (data.opt_in) await pool.query(`INSERT INTO leaderboard_event_jobs(event_id)
    SELECT DISTINCT e.id FROM events e JOIN rides r ON r.event_id=e.id AND r.created_by_id=e.created_by_id
      WHERE e.created_by_id=$1 AND r.social_eligible=true AND r.is_deleted=false
      AND r.ended_at>now()-interval '90 days' ON CONFLICT(event_id) DO NOTHING`, [uid]);
  res.json(UpdateLeaderboardPreferenceResponse.parse({ ...membership, opt_in: data.opt_in }));
}));
export default router;
