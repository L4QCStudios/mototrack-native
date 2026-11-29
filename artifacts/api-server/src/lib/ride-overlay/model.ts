import { outside, overview, sharedLine, simplify, validPoints, type LinePoint, type Zone } from "../social/geometry";
import type { CreateRideOverlayBody } from "@workspace/api-zod";
import type { z } from "zod/v4";
import type { Row } from "../redline-models";
import type { OverlayArtModel } from "./art";
type RideOverlayOptions = z.infer<typeof CreateRideOverlayBody>;

const measured = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const number = (v: unknown, factor = 1) => measured(v) ? (v * factor).toFixed(1) : "N/A";
function time(v: unknown) {
  if (!measured(v)) return "N/A";
  const seconds = Math.round(v * 60), hours = Math.floor(seconds / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours ? `${hours}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}` : `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}
/** Neither precise coordinates nor hidden point timing enter the image model.
 * Recheck edges after downsampling so a chord cannot cross a hidden zone. */
export function exportRoute(row: Row, privateZones: Zone[]): OverlayArtModel["route"] {
  const base: LinePoint[] = Array.isArray(row.simplified_route) && row.simplified_route.length
    ? row.simplified_route.filter((p: LinePoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180)
    : simplify(validPoints(row.route_points));
  if (base.length < 2) return [];
  // Exports hide the start/end even for owners who have not configured zones.
  const hidden = [...privateZones, { ...base[0], radius_m: 250 }, { ...base.at(-1)!, radius_m: 250 }];
  const safe = outside(overview(sharedLine(base, hidden), 256), hidden, 60);
  const drawable: LinePoint[] = [];
  for (let i = 0; i < safe.length; i++) {
    if (i && !safe[i].breakBefore || i + 1 < safe.length && !safe[i + 1].breakBefore) drawable.push(safe[i]);
  }
  if (drawable.length < 2) return [];
  // Local equirectangular projection, unwrapping the date line without stretching
  // a short Pacific crossing across the whole globe.
  const origin = drawable[0].lng, cos = Math.max(.0001, Math.cos(drawable[0].lat * Math.PI / 180));
  const projected = drawable.map(p => ({ x: (((p.lng - origin + 540) % 360) - 180) * cos, y: -p.lat, breakBefore: !!p.breakBefore }));
  const minX = Math.min(...projected.map(p => p.x)), minY = Math.min(...projected.map(p => p.y));
  const span = Math.max(.00001, Math.max(...projected.map(p => p.x)) - minX, Math.max(...projected.map(p => p.y)) - minY);
  const cx = (1 - (Math.max(...projected.map(p => p.x)) - minX) / span) / 2;
  const cy = (1 - (Math.max(...projected.map(p => p.y)) - minY) / span) / 2;
  return projected.map(p => ({ x: cx + (p.x - minX) / span, y: cy + (p.y - minY) / span, breakBefore: p.breakBefore }));
}
export function overlayModel(row: Row, options: RideOverlayOptions, privateZones: Zone[]): OverlayArtModel {
  const km = options.units === "km", factor = km ? 1.609344 : 1, speedUnit = km ? "km/h" : "mph";
  const values = {
    distance: { label: "DISTANCE", value: number(row.distance_mi, factor), unit: km ? "km" : "mi" },
    time: { label: "RIDE TIME", value: time(row.duration_min), unit: "" },
    average: { label: "AVG SPEED", value: number(row.avg_speed_mph, factor), unit: speedUnit },
    top: { label: "TOP SPEED", value: number(row.max_speed_mph, factor), unit: speedUnit },
  };
  return { title: options.include_title ? String(row.title ?? "").slice(0, 120) : "", date: String(row.ride_date).slice(0, 10),
    stats: options.stats.map(k => values[k]), route: options.include_route ? exportRoute(row, privateZones) : [] };
}
