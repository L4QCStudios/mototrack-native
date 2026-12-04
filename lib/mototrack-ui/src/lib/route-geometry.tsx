/** Product-agnostic route geometry: fits points into an SVG viewBox. */
export type RoutePoint = { x: number; y: number };
export type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

export const VIEW = 100;

export function boundsOf(sets: RoutePoint[][]): Bounds | null {
  const all = sets.flat().filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (all.length === 0) return null;
  return {
    minX: Math.min(...all.map(p => p.x)), maxX: Math.max(...all.map(p => p.x)),
    minY: Math.min(...all.map(p => p.y)), maxY: Math.max(...all.map(p => p.y)),
  };
}

/** Projects into 0..VIEW preserving aspect ratio. invertY puts north (larger y, e.g. latitude) at the top. */
export function project(points: RoutePoint[], b: Bounds, pad = 8, invertY = true): RoutePoint[] {
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY) || 1;
  const scale = (VIEW - pad * 2) / span;
  const ox = (VIEW - (b.maxX - b.minX) * scale) / 2;
  const oy = (VIEW - (b.maxY - b.minY) * scale) / 2;
  return points.map(p => ({
    x: ox + (p.x - b.minX) * scale,
    y: invertY ? VIEW - (oy + (p.y - b.minY) * scale) : oy + (p.y - b.minY) * scale,
  }));
}

export function toPath(points: RoutePoint[]): string {
  return points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
}
