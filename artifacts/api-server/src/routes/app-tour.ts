import { Router } from "express";
import { pool } from "@workspace/db";
import { GetAppTourResponse, UpdateAppTourBody, UpdateAppTourResponse } from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";

const router = Router();
router.get("/", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const result = await pool.query("SELECT app_tour_status FROM redline_users WHERE id=$1", [user.id]);
  res.json(GetAppTourResponse.parse({ owner_id: user.id, status: result.rows[0]?.app_tour_status, version: 1 }));
});
router.patch("/", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const input = UpdateAppTourBody.parse(req.body);
  // A token/cookie can change while an earlier account's request is being sent.
  if (input.owner_id !== user.id) {
    res.status(409).json({ error: "The signed-in account changed. Reopen the tour and try again." }); return;
  }
  const result = await pool.query(`UPDATE redline_users SET app_tour_status =
    CASE WHEN app_tour_status='completed' THEN 'completed' ELSE $2 END
    WHERE id=$1 RETURNING app_tour_status`, [user.id, input.status]);
  if (!result.rows[0]) { res.status(401).json({ error: "Sign in again to remember this choice." }); return; }
  res.json(UpdateAppTourResponse.parse({ owner_id: user.id, status: result.rows[0].app_tour_status, version: 1 }));
});
export default router;
