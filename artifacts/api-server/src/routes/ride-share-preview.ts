import { Router } from "express";
import { pool } from "@workspace/db";
import { CreateRideSharePreviewBody, CreateRideSharePreviewParams, CreateRideSharePreviewResponse } from "@workspace/api-zod";
import type { z } from "zod/v4";
import { identity } from "../lib/redline-identity";
import { internalMediaId, previewMediaAccessSql } from "../lib/ride-access";
import { sharedRideSnapshot, type Sql } from "../lib/social/store";
import type { Row } from "../lib/redline-models";

const router = Router();
type RideSharePreview = z.infer<typeof CreateRideSharePreviewResponse>;
type RideSharedCard = NonNullable<RideSharePreview["ride"]>;

/** No media-owner bypass: evaluate the same restrictive linked-ride policy. */
async function previewPhotos(c: Sql, row: Row, audience: "public" | "crew") {
  const profile = (await c.query("SELECT display_name,avatar_url FROM riders WHERE created_by_id=$1", [row.created_by_id])).rows[0];
  const photos: string[] = (row.photos ?? []).filter((p: unknown): p is string => typeof p === "string");
  const avatar: string | null = row.rider_avatar || profile?.avatar_url || null;
  const ids = [...new Set([...photos, avatar].map(internalMediaId).filter((id): id is string => id !== null))];
  const values: unknown[] = [ids];
  const access = previewMediaAccessSql(row.created_by_id, row.id, audience, value => { values.push(value); return "$" + values.length; });
  const allowed = new Set<string>(ids.length
    ? (await c.query(`SELECT m.id FROM redline_media m WHERE m.id=ANY($1::text[]) AND ${access}`, values)).rows.map(m => m.id)
    : []);
  const eligible = (uri: string | null): string | null => {
    const id = internalMediaId(uri);
    if (id) return allowed.has(id) ? `/api/redline/media/${id}` : null;
    // External hosted photos have the same host-dependent accessibility as live cards.
    if (!uri) return null;
    try { const url = new URL(uri); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? uri : null; }
    catch { return null; }
  };
  return {
    name: row.rider_name ?? profile?.display_name ?? "Rider",
    avatar: eligible(avatar), photo: eligible(photos[0] ?? null),
    hidden: photos.filter(p => !eligible(p)).length,
  };
}

router.post("/rides/:rideId/share-preview", async (req, res): Promise<void> => {
  res.set("Cache-Control", "private, no-store"); res.vary("Authorization"); res.vary("Cookie");
  const user = (await identity(req, true))!;
  if (req.header("X-Share-Preview-Account") && req.header("X-Share-Preview-Account") !== user.id) {
    res.status(403).json({ error: "Your account changed. Reopen this ride before previewing." }); return;
  }
  const { rideId } = CreateRideSharePreviewParams.parse(req.params);
  const { audience } = CreateRideSharePreviewBody.strict().parse(req.body);
  const c = await pool.connect();
  let result: RideSharePreview;
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const row = (await c.query("SELECT * FROM rides WHERE id=$1 AND created_by_id=$2 AND is_deleted=false", [rideId, user.id])).rows[0];
    if (!row) {
      await c.query("ROLLBACK"); res.status(404).json({ error: "Your saved ride was not found." }); return;
    }
    const flags = (await c.query(`SELECT
      EXISTS(SELECT 1 FROM privacy_settings age WHERE age.owner_id=$1 AND age.birth_date<=CURRENT_DATE-interval '18 years') AS adult,
      EXISTS(SELECT 1 FROM community_restrictions safety WHERE safety.user_id=$1 AND safety.active=true) AS restricted,
      ($2::text IS NULL OR EXISTS(SELECT 1 FROM community_content_reviews review
        WHERE review.id=$2 AND review.owner_id=$1 AND review.entity='Ride' AND review.state='approved')) AS reviewed`,
      [user.id, row.community_review_id ?? null])).rows[0];
    const status = audience === "private" ? "private" : flags.restricted ? "account_restricted"
      : audience === "public" && !flags.adult ? "age_restricted" : !flags.reviewed ? "content_review" : "available";
    result = { audience, saved_audience: row.visibility, status, hidden_photo_count: 0, ride: null };
    if (status === "available" && audience !== "private") {
      const shared = await sharedRideSnapshot(row, c);
      const media = await previewPhotos(c, row, audience);
      const number = (key: string): number | null => typeof shared[key] === "number" && Number.isFinite(shared[key]) ? shared[key] : null;
      const text = (key: string): string | null => typeof shared[key] === "string" ? shared[key] : null;
      // Explicit whitelist. Never spread an owner row into the preview DTO.
      const card: RideSharedCard = {
        id: row.id, title: shared.title, rider_name: media.name, rider_avatar: media.avatar,
        ride_date: row.ride_date instanceof Date ? row.ride_date.toISOString().slice(0, 10) : text("ride_date")?.slice(0, 10) ?? null,
        road_name: text("road_name"), ride_type: text("ride_type"), photo_url: media.photo,
        distance_mi: number("distance_mi"), duration_min: number("duration_min"), max_speed_mph: number("max_speed_mph"),
        event_ride: !!row.event_id, group_ride: !!row.group_id,
        simplified_route: shared.simplified_route, trace: shared.trace,
      };
      result.ride = card; result.hidden_photo_count = media.hidden;
    }
    result = CreateRideSharePreviewResponse.parse(result);
    await c.query("COMMIT");
  } catch (error) { await c.query("ROLLBACK"); throw error; }
  finally { c.release(); }
  res.json(result);
});

export default router;
