/** Own GPS only. Nothing in this module queries or stores provider map data. */
export type Point = { lat: number; lng: number; t: number; accuracy?: number; speed?: number; heading?: number; breakBefore?: boolean };
export type LinePoint = { lat: number; lng: number; breakBefore?: boolean };
export type Zone = { lat: number; lng: number; radius_m: number };
const RAD = Math.PI / 180;
export const MAX_GAP_MS = 10_000;
export const RETENTION_MS = 90 * 86400_000;
export const LATE_MS = 48 * 3600_000;
export function meters(a: LinePoint, b: LinePoint) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lng - a.lng) * RAD / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function bearing(a: LinePoint, b: LinePoint) {
  const d = (b.lng - a.lng) * RAD;
  return (Math.atan2(Math.sin(d) * Math.cos(b.lat * RAD),
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(d)) / RAD + 360) % 360;
}
export function directionDifference(a: number, b: number) { return Math.abs((a - b + 540) % 360 - 180); }
export function adult(birthDate: unknown, now = new Date()) {
  if (!birthDate) return false;
  const value = birthDate instanceof Date ? birthDate.toISOString().slice(0, 10) : String(birthDate);
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const born = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+born) || born.toISOString().slice(0, 10) !== value) return false;
  const threshold = new Date(now); threshold.setUTCFullYear(threshold.getUTCFullYear() - 18);
  return +born <= +threshold && +born >= Date.UTC(1900, 0, 1);
}
export function validPoints(input: unknown, now = Date.now()): Point[] {
  if (!Array.isArray(input)) return [];
  const sorted = input.filter(p => p && [p.lat, p.lng, p.t].every(Number.isFinite) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && p.t >= 0 && p.t <= now + 5000 &&
    (p.accuracy == null || Number.isFinite(p.accuracy) && p.accuracy >= 0 && p.accuracy <= 50))
    .sort((a, b) => a.t - b.t);
  const result: Point[] = [];
  for (const p of sorted) {
    const previous = result.at(-1);
    if (previous && p.t === previous.t) continue;
    const gap = previous ? p.t - previous.t : Infinity;
    if (previous && !p.breakBefore && gap < 120000 && meters(previous, p) / (gap / 1000) > 100.584) continue;
    result.push({ lat: p.lat, lng: p.lng, t: p.t,
      ...(p.accuracy == null ? {} : { accuracy: p.accuracy }),
      ...(Number.isFinite(p.speed) && p.speed >= 0 ? { speed: p.speed } : {}),
      ...(Number.isFinite(p.heading) && p.heading >= 0 && p.heading <= 360 ? { heading: p.heading } : {}),
      ...(!previous || p.breakBefore || gap > 120000 ? { breakBefore: true } : {}) });
  }
  return result;
}
export function metrics(points: Point[]) {
  let distance = 0, seconds = 0, sampleCount = points.length ? 1 : 0;
  let anchor = points[0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    if (b.breakBefore || b.t - a.t > 120000) { anchor = b; sampleCount++; continue; }
    seconds += (b.t - a.t) / 1000;
    if (anchor && meters(anchor, b) > 3.218688) { distance += meters(anchor, b); anchor = b; sampleCount++; }
  }
  const miles = distance / 1609.344, speed = seconds > 0 ? miles * 3600 / seconds : 0;
  return { miles, seconds, speed, sampleCount, eligible: miles >= .5 && seconds >= 120 && speed >= 5 };
}
/** Distance from a zone to an edge, including edges with both endpoints outside. */
export function edgeHits(a: LinePoint, b: LinePoint, z: Zone, margin = 0) {
  const k = Math.max(.00001, Math.cos(z.lat * RAD));
  const wrap = (v: number) => (v + 540) % 360 - 180;
  const da = wrap(a.lng - z.lng), db = da + wrap(b.lng - a.lng);
  const ax = da * k * 111195, ay = (a.lat - z.lat) * 111195;
  const bx = db * k * 111195, by = (b.lat - z.lat) * 111195;
  const dx = bx - ax, dy = by - ay;
  const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + u * dx, ay + u * dy) <= z.radius_m + margin;
}
export function outside<T extends LinePoint>(points: T[], zones: Zone[], margin = 0): (T & { breakBefore?: boolean })[] {
  const result: T[] = []; let gap = true, previous: T | undefined;
  for (const p of points) {
    if (zones.some(z => meters(p, z) <= z.radius_m + margin)) { gap = true; previous = p; continue; }
    const blocked = previous && zones.some(z => edgeHits(previous!, p, z, margin));
    result.push({ ...p, ...(gap || blocked || p.breakBefore ? { breakBefore: true } : {}) });
    gap = false; previous = p;
  }
  return result;
}
/** Simplify by distance without joining segments or retaining timestamps. */
export function simplify(points: LinePoint[], tolerance = 20): LinePoint[] {
  const output: LinePoint[] = [];
  let last: LinePoint | undefined;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!, next = points[i + 1];
    if (!last || p.breakBefore || !next || next.breakBefore || meters(last, p) >= tolerance) {
      const clean = { lat: p.lat, lng: p.lng, ...(p.breakBefore ? { breakBefore: true } : {}) };
      output.push(clean); last = p;
    }
  }
  return output.length > 3000 ? overview(output, 3000) : output;
}
/** Bounded display geometry. Propagate every skipped break instead of joining it. */
export function overview(points: LinePoint[], cap = 128): LinePoint[] {
  if (points.length <= cap) return points;
  const output: LinePoint[] = [], step = Math.ceil(points.length / Math.max(1, cap - 1));
  let gap = true;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    gap ||= !!p.breakBefore;
    if (i % step === 0 || i === points.length - 1) {
      output.push({ lat: p.lat, lng: p.lng, ...(gap ? { breakBefore: true } : {}) }); gap = false;
    }
  }
  return output;
}
export function sharedLine(points: LinePoint[], zones: Zone[]) {
  // Quantization ensures public coordinates are not the original raw GPS samples.
  const trimmed = outside(points, zones, 60).map(p => ({
    lat: Math.round(p.lat * 2000) / 2000, lng: Math.round(p.lng * 2000) / 2000,
    ...(p.breakBefore ? { breakBefore: true } : {}),
  }));
  // Simplification can create a new shortcut chord. Check its edges again,
  // not just the pre-simplified vertices, including on full detail responses.
  return outside(simplify(outside(trimmed, zones, 30), 35), zones);
}
export function safeMatchingPoints(points: Point[], zones: Zone[]) {
  return outside(points.filter(p => p.accuracy != null && p.accuracy <= 50), zones, 5);
}
type Position = Point & { direction?: number; moving: boolean };
function interpolate(points: Point[], t: number, cursor: { i: number }): Position | null {
  while (cursor.i + 1 < points.length && points[cursor.i + 1]!.t <= t) cursor.i++;
  const a = points[cursor.i], b = points[cursor.i + 1];
  if (!a || !b || a.t > t || b.breakBefore || b.t - a.t > MAX_GAP_MS || b.t <= a.t) return null;
  const u = (t - a.t) / (b.t - a.t), movement = meters(a, b);
  const dlng = ((b.lng - a.lng + 540) % 360) - 180;
  return { lat: a.lat + (b.lat - a.lat) * u, lng: ((a.lng + dlng * u + 540) % 360) - 180, t,
    direction: movement >= 1 ? bearing(a, b) : a.heading, moving: movement / ((b.t - a.t) / 1000) >= 1 };
}
export function compareRides(a: Point[], b: Point[]) {
  const start = Math.max(a[0]?.t ?? Infinity, b[0]?.t ?? Infinity);
  const end = Math.min(a.at(-1)?.t ?? -Infinity, b.at(-1)?.t ?? -Infinity);
  const overlap = Math.max(0, Math.floor((end - start) / 1000));
  let together = 0, encounter: Position | null = null;
  const ca = { i: 0 }, cb = { i: 0 };
  for (let t = Math.ceil(start / 1000) * 1000; t < end; t += 1000) {
    const pa = interpolate(a, t, ca), pb = interpolate(b, t, cb);
    if (!pa || !pb) continue; // Unknown seconds still stay in the overlap denominator.
    const distance = meters(pa, pb);
    if (distance <= 50) encounter = pa; // most recent, even a one-second opposite-direction pass
    if (distance <= 100 && pa.moving && pb.moving && pa.direction != null && pb.direction != null &&
      directionDifference(pa.direction, pb.direction) <= 60) together++;
  }
  return { group: overlap >= 600 && together / Math.max(1, overlap) >= .7, overlap, together, encounter };
}
