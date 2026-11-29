import { Router } from "express";
import { pool } from "@workspace/db";
import { CreateRideOverlayBody, CreateRideOverlayParams, CreateRideOverlayResponse } from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";
import { zones } from "../lib/social/store";
import { overlayModel } from "../lib/ride-overlay/model";
import { renderOverlay } from "../lib/ride-overlay/render";
import { ridePromotion } from "../lib/ride-overlay/promotion";

const router = Router();
router.post("/rides/:rideId/overlay", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  if (req.header("X-Overlay-Account") && req.header("X-Overlay-Account") !== user.id) {
    res.status(403).json({ error: "Your account changed. Reopen this ride before exporting." }); return;
  }
  const { rideId } = CreateRideOverlayParams.parse(req.params), options = CreateRideOverlayBody.parse(req.body);
  if (new Set(options.stats).size !== options.stats.length) {
    res.status(400).json({ error: "Choose each statistic only once." }); return;
  }
  const c = await pool.connect();
  let model, day: string, language = "en";
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const row = (await c.query(`SELECT id,title,ride_date::text,distance_mi,duration_min,avg_speed_mph,max_speed_mph,
      CASE WHEN $3 THEN simplified_route ELSE '[]'::jsonb END AS simplified_route,
      CASE WHEN $3 THEN route_points ELSE '[]'::jsonb END AS route_points
      FROM rides WHERE id=$1 AND created_by_id=$2 AND is_deleted=false`, [rideId, user.id, options.include_route])).rows[0];
    if (!row) { await c.query("ROLLBACK"); res.status(404).json({ error: "Your saved ride was not found." }); return; }
    model = overlayModel(row, options, options.include_route ? await zones(c, user.id) : []);
    const preferences = (await c.query("SELECT language,locale FROM redline_users WHERE id=$1", [user.id])).rows[0];
    language = preferences?.language && preferences.language !== "auto" ? preferences.language : preferences?.locale || "en";
    day = /^\d{4}-\d{2}-\d{2}$/.test(row.ride_date) ? row.ride_date : "ride";
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK"); throw e; }
  finally { c.release(); }
  const promotion = ridePromotion(undefined, language);
  const output = await renderOverlay(model, options, promotion);
  res.set("Cache-Control", "private, no-store");
  res.json(CreateRideOverlayResponse.parse({
    png_base64: output.png.toString("base64"), mime_type: "image/png",
    filename: `MotoTrack-${options.include_title ? day + "-" : ""}${options.layout}.png`, width: output.width, height: output.height, route_included: output.route_included,
    app_download_url: promotion.url, share_text: promotion.shareText,
  }));
});
export default router;
