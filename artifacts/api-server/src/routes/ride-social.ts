import { Router, type Request, type Response, type NextFunction } from "express";
import { timingSafeEqual, createHash } from "node:crypto";
import { pool } from "@workspace/db";
import { identity } from "../lib/redline-identity";
import { act } from "../lib/social/actions";
import { state, groupView, encounters, eventView } from "../lib/social/views";
import { publicEvent } from "../lib/official-events";
import { fail } from "../lib/social/store";
import { notBlockedSql } from "../lib/ride-access";
import { runSocialJobs } from "../lib/social/worker";
import { GetDeviceDeletionStatusBody } from "@workspace/api-zod";
import { verifyDeviceProof } from "../lib/social/device-proof";
const router = Router();
const route = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
router.post("/device-status", route(async (req, res) => {
  const data = GetDeviceDeletionStatusBody.parse(req.body);
  const hash = verifyDeviceProof(data.proof);
  res.json({ deleted: !!(await pool.query("SELECT 1 FROM deleted_accounts WHERE user_hash=$1", [hash])).rowCount });
}));
router.get("/", route(async (req, res) => res.json(await state((await identity(req, true))!.id))));
router.post("/action", route(async (req, res) => {
  const result = await act((await identity(req, true))!.id, req.body);
  res.json(result);
  if (process.env.NODE_ENV !== "test") void runSocialJobs().catch(() => {}); // durable queue is authoritative
}));
router.get("/encounters/:rideId", route(async (req, res) => res.json(await encounters(pool, String(req.params.rideId), (await identity(req, true))!.id))));
router.get("/groups/:groupId", route(async (req, res) => {
  const group = await groupView(pool, String(req.params.groupId), await identity(req));
  if (!group) fail(404, "Group ride not found.");
  res.json(group);
}));
router.get("/events/:eventId", route(async (req, res) => res.json(await eventView(pool, String(req.params.eventId), await identity(req)))));
router.get("/event-suggestions", route(async (req, res) => {
  const user = (await identity(req, true))!;
  const from = Number(req.query.started_at), to = Number(req.query.ended_at);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to || to - from > 7 * 86400_000) fail(400, "Invalid ride time window.");
  const values: unknown[] = [user.id, new Date(from), new Date(to)];
  const access = notBlockedSql(user, x => { values.push(x); return "$" + values.length; }, "e.created_by_id");
  res.json((await pool.query(`SELECT e.* FROM events e JOIN event_rsvps r ON r.event_id=e.id
    WHERE r.created_by_id=$1 AND e.starts_at<=$3 AND COALESCE(e.ends_at,e.starts_at)>=$2 AND ${access} ORDER BY e.starts_at LIMIT 30`, values)).rows.map(row => publicEvent(row, user)));
}));
router.post("/maintenance", route(async (req, res) => {
  const expected = process.env.SOCIAL_JOB_SECRET, supplied = req.header("x-mototrack-job-secret");
  const hash = (v: string) => createHash("sha256").update(v).digest();
  if (!expected || !supplied || !timingSafeEqual(hash(expected), hash(supplied))) fail(403, "Not authorized.");
  res.json(await runSocialJobs());
}));
export default router;
