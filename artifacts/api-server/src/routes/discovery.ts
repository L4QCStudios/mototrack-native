import { Router, type Request, type Response, type NextFunction } from "express";
import { pool } from "@workspace/db";
import { z } from "zod/v4";
import { identity } from "../lib/redline-identity";
import { discoveryState, discoveryTransaction, enqueueRide, kickDiscovery, summaryFor, usableRide } from "../lib/discovery-jobs";
import { novelLength, tileFor } from "../lib/discovery-geometry";
import { getRoadTile, OSM_ATTRIBUTION } from "../lib/discovery-provider";

const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res)).catch(next); };
const missing = () => { throw Object.assign(new Error("Ride not found."), { status: 404 }); };
export function createDiscoveryRouter(loadTile = getRoadTile, kick = kickDiscovery) {
  const router = Router();
  router.get("/", asyncRoute(async (req, res) => {
    const user = (await identity(req, true))!;
    res.json(await discoveryState(user.id));
  }));
  router.get("/nearby", asyncRoute(async (req, res) => {
    const user = (await identity(req, true))!;
    const point = z.object({ lat: z.coerce.number().min(-85).max(85), lng: z.coerce.number().min(-180).max(180) }).parse(req.query);
    const data = await loadTile(tileFor(point));
    const b = data.bounds;
    const owned = (await pool.query(`SELECT segment_id,geometry,length_m FROM discovered_segments WHERE user_id=$1
      AND (geometry->'a'->>'lat')::float8 BETWEEN $2 AND $3 AND (geometry->'a'->>'lng')::float8 BETWEEN $4 AND $5`,
      [user.id,b.south-.003,b.north+.003,b.west-.003,b.east+.003])).rows;
    const ownedById = new Map(owned.map(s => [s.segment_id, s]));
    const evidence = owned.map(s=>s.geometry);
    res.json({
      ...data, segments: data.segments.map(s => {
        const earned = ownedById.get(s.id);
        // Keep the owner's originally earned geometry/length stable across provider refreshes.
        return { id: s.id, edge_id: s.edge_id, name: s.name, length_m: earned?.length_m ?? s.length_m,
          a: earned?.geometry.a ?? s.a, b: earned?.geometry.b ?? s.b,
          discovered: !!earned || novelLength(s,evidence) < .01 };
      }),
      source: "© OpenStreetMap contributors · ODbL", attribution_url: OSM_ATTRIBUTION,
      notice: data.stale ? "Showing cached road data while the provider is unavailable." :
        "Geographic street map, not navigation. Gray: not yet discovered; highlighted: your confirmed roads.",
    });
  }));
  router.get("/riders/:riderId", asyncRoute(async (req, res) => {
    const rider = (await pool.query("SELECT created_by_id FROM riders WHERE id=$1", [req.params.riderId])).rows[0];
    if (!rider) throw Object.assign(new Error("Rider not found."), { status: 404 });
    // Deliberate public allowlist: no coordinate, private ride ID, timestamp or processing status.
    res.json(await summaryFor(rider.created_by_id));
  }));
  router.post("/process", asyncRoute(async (req, res) => {
    const user = (await identity(req, true))!;
    const body = z.object({ ride_id: z.string().min(1).max(128).optional() }).parse(req.body ?? {});
    if (body.ride_id) {
      const ride = (await pool.query("SELECT id,created_by_id,route_points,is_deleted FROM rides WHERE id=$1 AND created_by_id=$2 AND NOT is_deleted", [body.ride_id, user.id])).rows[0];
      if (!ride) missing();
      await discoveryTransaction(client => enqueueRide(client, ride));
    }
    const pending = (await pool.query(`SELECT count(*)::int AS n FROM discovery_jobs j JOIN rides r ON r.id=j.ride_id
      WHERE j.user_id=$1 AND NOT r.is_deleted AND j.status IN ('pending','processing')`, [user.id])).rows[0].n;
    res.status(202).json({ queued: pending, message: pending ? "Matching queued. Your ride is already saved; do not save it again." : "No pending matching. Repeat roads never earn duplicate points." });
    kick(user.id);
  }));
  router.post("/backfill", asyncRoute(async (req, res) => {
    const user = (await identity(req, true))!;
    const rides = (await pool.query(`SELECT r.id,r.created_by_id,r.route_points FROM rides r WHERE r.created_by_id=$1
      AND NOT r.is_deleted AND r.id NOT LIKE 'demo-%' AND jsonb_array_length(r.route_points)>=3
      AND NOT EXISTS(SELECT 1 FROM discovery_jobs j WHERE j.ride_id=r.id) ORDER BY r.created_date LIMIT 20`, [user.id])).rows;
    let queued = 0;
    await discoveryTransaction(async client => {
      for (const ride of rides) {
        const added = await enqueueRide(client, ride);
        if (usableRide(ride)) queued += added;
      }
    });
    res.status(202).json({ queued, message: queued ? `${queued} recorded rides queued. Continue matching for remaining areas; import again if more history remains.` :
      "No new usable recorded GPS rides. Demo rides and decorative traces do not count." });
    kick(user.id);
  }));
  return router;
}
export default createDiscoveryRouter();
