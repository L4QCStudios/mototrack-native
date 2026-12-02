import { Router, type Request, type Response, type NextFunction } from "express";
import { pool } from "@workspace/db";
import { GetEventAreasResponse, GetNearbyEventsResponse, GetMyEventsResponse } from "@workspace/api-zod";
import { z } from "zod/v4";
import { identity } from "../lib/redline-identity";
import { EVENT_RADIUS_KM, eventArea, searchEventAreas } from "../lib/event-areas";
import { communityVisibleSql } from "../lib/community-policy";
import { publicEvent } from "../lib/official-events";

const router = Router();
const route = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
const coordinate = (min: number, max: number) => z.preprocess(v => typeof v === "string" && v.trim() ? Number(v) : v,
  z.number().finite().min(min).max(max));
const coordinates = z.object({ lat: coordinate(-90, 90), lng: coordinate(-180, 180) });
const pageOffset = (query: Request["query"]) => (z.coerce.number().int().min(1).max(1000).default(1).parse(query.page) - 1) * 100;
const visible = `(${communityVisibleSql("e.created_by_id", "$1")} AND NOT EXISTS(SELECT 1 FROM rider_blocks b WHERE
  (b.owner_id=$1 AND b.target_id=e.created_by_id) OR (b.target_id=$1 AND b.owner_id=e.created_by_id)))`;
const attendance = `(SELECT r.id FROM event_rsvps r WHERE r.event_id=e.id AND r.created_by_id=$1) AS my_rsvp_id,
  (SELECT count(*)::int FROM event_rsvps r WHERE r.event_id=e.id) AS going_count`;
const wire = (rows: unknown[]) => JSON.parse(JSON.stringify(rows));

router.get("/event-areas", route(async (req, res) => {
  if (req.query.lat !== undefined || req.query.lng !== undefined) {
    const p = coordinates.parse(req.query);
    res.json(GetEventAreasResponse.parse({ items: [eventArea(p.lat, p.lng)] }));
  } else {
    const query = z.string().trim().min(2).max(80).parse(req.query.query);
    res.json(GetEventAreasResponse.parse({ items: searchEventAreas(query) }));
  }
}));
router.get("/nearby-events", route(async (req, res) => {
  const user = await identity(req);
  const p = coordinates.parse(req.query);
  // Great-circle distance handles the international date line and poles.
  // Filtering happens before LIMIT; distant/global results cannot crowd out locals.
  const rows = (await pool.query(`WITH nearby AS (
    SELECT e.*,${attendance},
      6371.0088*2*asin(sqrt(least(1.0,greatest(0.0,
        power(sin(radians(e.location_lat-$2)/2),2)+cos(radians($2))*cos(radians(e.location_lat))*
        power(sin(radians(e.location_lng-$3)/2),2))))) AS distance_km
    FROM events e JOIN pg_timezone_names tz ON tz.name=e.timezone
    WHERE e.location_lat IS NOT NULL AND e.location_lng IS NOT NULL
      AND COALESCE(e.ends_at,e.starts_at,(e.event_date+1)::timestamp AT TIME ZONE tz.name)>now()
      AND ${visible})
    SELECT nearby.*,nearby.event_date::text AS event_date FROM nearby WHERE distance_km<=$4
      ORDER BY nearby.distance_km,nearby.event_date,nearby.id LIMIT 101 OFFSET $5`,
  [user?.id ?? null, p.lat, p.lng, EVENT_RADIUS_KM, pageOffset(req.query)])).rows;
  res.json(GetNearbyEventsResponse.parse({ items: wire(rows.slice(0, 100).map(row => publicEvent(row, user))), radius_km: EVENT_RADIUS_KM, has_more: rows.length > 100 }));
}));
router.get("/my-events", route(async (req, res) => {
  const user = (await identity(req, true))!;
  const rows = (await pool.query(`SELECT e.*,e.event_date::text AS event_date,${attendance} FROM events e
    WHERE (e.created_by_id=$1 OR EXISTS(SELECT 1 FROM event_rsvps r WHERE r.event_id=e.id AND r.created_by_id=$1))
      AND ${visible} ORDER BY e.event_date DESC,e.id LIMIT 101 OFFSET $2`, [user.id, pageOffset(req.query)])).rows;
  res.json(GetMyEventsResponse.parse({ items: wire(rows.slice(0, 100).map(row => publicEvent(row, user))), radius_km: EVENT_RADIUS_KM, has_more: rows.length > 100 }));
}));
export default router;
