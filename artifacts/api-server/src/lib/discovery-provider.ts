import { pool } from "@workspace/db";
import { segmentsFromOsm, type Bounds, type Segment, type Point, tileFor } from "./discovery-geometry";

export const OSM_ATTRIBUTION = "https://www.openstreetmap.org/copyright";
const failures = new Map<string, number>();
const inflight = new Map<string, Promise<RoadTile>>();
export type RoadTile = { segments: Segment[]; fetched_at: string; stale: boolean; bounds: Bounds };

// Official instance listing / terms:
// https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
// Regional Geofabrik extracts on dresel; the global Private.coffee instance covers border areas.
export function providerUrl(p: Point) {
  let region: string | undefined;
  if (p.lng < -30 && p.lat >= 24) region = "api-na";
  // Central America / Mexico's overlapping regional boundaries use the global source.
  else if (p.lng < -30 && p.lat < 5) region = "api-sa";
  else if (p.lat < -10 && p.lng > 100 || p.lat < 24 && p.lng > 140) region = "api-oc";
  else if (p.lat > 36 && p.lng > -25 && p.lng < 45) region = "api";
  else if (p.lat < 30 && p.lng > -20 && p.lng < 32 || p.lat < 12 && p.lng >= 32 && p.lng < 52) region = "api-af";
  else if (p.lat >= 0 && p.lat < 50 && p.lng > 52 || p.lat >= -10 && p.lat < 0 && p.lng > 95) region = "api-as";
  return region ? `https://ovp.dresel.systems/${region}/interpreter` : "https://overpass.private.coffee/api/interpreter";
}
const unavailable = (message: string) => Object.assign(new Error(message), { status: 503 });
export async function fetchOsm(bounds: Bounds): Promise<Segment[]> {
  const center = { lat: (bounds.south + bounds.north) / 2, lng: (bounds.west + bounds.east) / 2 };
  const url = new URL(providerUrl(center));
  // ~1 km tile plus 150 m overlap; never transmit the route, its owner, or ride ID.
  const pad = .0015;
  const box = `${Math.max(-85,bounds.south-pad)},${Math.max(-180,bounds.west-pad)},${Math.min(85,bounds.north+pad)},${Math.min(180,bounds.east+pad)}`;
  url.searchParams.set("data", `[out:json][timeout:12][maxsize:16777216];way["highway"~"^(residential|tertiary|secondary|primary|trunk|motorway|unclassified|living_street|service)(_link)?$"]["access"!~"^(private|no)$"]["motor_vehicle"!="no"]["motorcycle"!="no"](${box});out geom(${box});`);
  const gate = await pool.connect();
  let locked = false;
  try {
    // One public-provider request in flight across server processes, not one per rider.
    locked = (await gate.query("SELECT pg_try_advisory_lock(hashtext('redline:road-provider')) AS locked")).rows[0].locked;
    if (!locked) throw unavailable("Road matching is busy. Your ride is saved; try again shortly.");
    const response = await fetch(url, { signal: AbortSignal.timeout(18000), headers: { Accept: "application/json", "User-Agent": "Redline-road-discovery/1.0" } });
    if (!response.ok) throw unavailable(`The road provider is unavailable (${response.status}). Your saved rides and earned progress are safe. Retry later.`);
    if (Number(response.headers.get("content-length") || 0) > 4194304) throw unavailable("The road area is too dense to load safely.");
    const reader = response.body?.getReader();
    if (!reader) throw unavailable("The road provider returned no data.");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 4194304) { await reader.cancel(); throw unavailable("The road area is too dense to load safely."); }
      chunks.push(part.value);
    }
    const doc = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return segmentsFromOsm(doc, { south: bounds.south-pad, west: bounds.west-pad, north: bounds.north+pad, east: bounds.east+pad });
  } catch (error) {
    if ((error as any).status === 503) throw error;
    throw unavailable("Road data could not be reached. Check your connection and retry later. Your ride is saved.");
  } finally {
    if (locked) await gate.query("SELECT pg_advisory_unlock(hashtext('redline:road-provider'))");
    gate.release();
  }
}
// Dependency injection is for deterministic tests, never controlled by HTTP callers.
export async function getRoadTile(tile: ReturnType<typeof tileFor>, load = fetchOsm): Promise<RoadTile> {
  const cached = (await pool.query("SELECT * FROM discovery_tiles WHERE id=$1", [tile.id])).rows[0];
  const old = cached ? { segments: cached.segments as Segment[], fetched_at: cached.fetched_at.toISOString(), bounds: tile.bounds, stale: true } : null;
  if (cached && Date.now() - cached.fetched_at.getTime() < 30 * 86400000) return { ...old!, stale: false };
  if ((failures.get(tile.id) ?? 0) > Date.now()) {
    if (old) return old;
    throw unavailable("Road data is temporarily unavailable. Wait a minute, then retry. Your ride is saved.");
  }
  const existing = inflight.get(tile.id);
  if (existing) return existing;
  const request = (async () => {
    try {
      const segments = await load(tile.bounds);
      const saved = (await pool.query("INSERT INTO discovery_tiles(id,segments) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET segments=EXCLUDED.segments,fetched_at=now() RETURNING fetched_at", [tile.id, JSON.stringify(segments)])).rows[0];
      failures.delete(tile.id);
      return { segments, fetched_at: saved.fetched_at.toISOString(), bounds: tile.bounds, stale: false };
    } catch (error) {
      failures.set(tile.id, Date.now() + 60000);
      if (failures.size > 2000) failures.clear();
      if (old) return old;
      throw error;
    } finally { inflight.delete(tile.id); }
  })();
  inflight.set(tile.id, request);
  return request;
}
