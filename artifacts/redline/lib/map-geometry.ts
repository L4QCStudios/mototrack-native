import type { RoutePoint } from './types';
/** Bound native drawing and bridge traffic, preserving all skipped pause/privacy breaks. */
export function displayLine(points: RoutePoint[], cap = 2000): RoutePoint[] {
  const result: RoutePoint[] = [], step = Math.max(1, Math.ceil(points.length / Math.max(1, cap - 1)));
  let gap = true;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) { gap = true; continue; }
    gap ||= !!p.breakBefore;
    if (i % step === 0 || i === points.length - 1) {
      result.push({ lat: p.lat, lng: p.lng, ...(gap ? { breakBefore: true } : {}) }); gap = false;
    }
  }
  return result;
}
export function displayLines(points: RoutePoint[], routes: RoutePoint[][] = []) {
  const all = [points, ...routes].filter(r => r.length > 0);
  const cap = Math.min(2000, Math.max(2, Math.floor(4000 / Math.max(1, all.length))));
  return all.map(line => displayLine(line, cap));
}
