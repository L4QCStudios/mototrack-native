// OSM road data: © OpenStreetMap contributors, ODbL, https://www.openstreetmap.org/copyright
export type Point = { lat: number; lng: number };
export type Fix = Point & { t: number; accuracy?: number };
export type Bounds = { south: number; west: number; north: number; east: number };
export type Segment = {
  id: string; edge_id: string; node_a: string; node_b: string;
  name: string; length_m: number; a: Point; b: Point;
};
export const METERS_PER_MILE = 1609.344;
export const POINTS_PER_MILE = 100;
export const BADGES = [
  { id: "first-mile", title: "First mile", miles: 1 },
  { id: "local-explorer", title: "Local explorer", miles: 10 },
  { id: "neighborhood-scout", title: "Neighborhood scout", miles: 25 },
  { id: "road-finder", title: "Road finder", miles: 50 },
  { id: "community-explorer", title: "Community explorer", miles: 100 },
] as const;
export function score(meters: number) {
  const miles = meters / METERS_PER_MILE;
  const next = BADGES.find(b => miles + 1e-10 < b.miles);
  const previous = [...BADGES].reverse().find(b => miles + 1e-10 >= b.miles)?.miles ?? 0;
  return {
    meters, miles, points: Math.floor(miles * POINTS_PER_MILE + 1e-8), points_per_mile: POINTS_PER_MILE,
    badges: BADGES.map(b => ({ ...b, earned: miles + 1e-10 >= b.miles })),
    next_badge_miles: next?.miles ?? null,
    progress: next ? Math.max(0, Math.min(1, (miles - previous) / (next.miles - previous))) : 1,
  };
}
const rad = Math.PI / 180;
const earth = 6371008.8;
export function distance(a: Point, b: Point) {
  const v = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return earth * 2 * Math.asin(Math.sqrt(Math.min(1, v)));
}
function xy(p: Point, origin: Point) {
  return { x: (p.lng - origin.lng) * rad * earth * Math.cos(origin.lat * rad), y: (p.lat - origin.lat) * rad * earth };
}
type XY = { x: number; y: number };
function dotDirection(a: XY, b: XY, c: XY, d: XY) {
  const x = b.x - a.x, y = b.y - a.y, u = d.x - c.x, v = d.y - c.y;
  return (x * u + y * v) / (Math.hypot(x, y) * Math.hypot(u, v) || 1);
}
const validPoint = (p: any): p is Point => Number.isFinite(p?.lat) && Math.abs(p.lat) <= 85 && Number.isFinite(p?.lng) && Math.abs(p.lng) <= 180;
export function trustedPairs(raw: unknown): [Fix, Fix][] {
  if (!Array.isArray(raw)) return [];
  const pairs: [Fix, Fix][] = [], run: [Fix, Fix][] = [];
  let runLength = 0;
  const flush = () => {
    // Require a continuous, directionally consistent run, not a stationary GPS wobble.
    if (run.length >= 2 && runLength >= 15) pairs.push(...run);
    run.length = 0; runLength = 0;
  };
  for (let i = 1; i < Math.min(raw.length, 100000); i++) {
    const a = raw[i - 1] as Fix, b = raw[i] as Fix;
    const valid = [a, b].every(p => validPoint(p) && Number.isFinite(p.t) && p.t >= 946684800000 &&
      p.t <= Date.now() + 300000 && (p.accuracy === undefined || Number.isFinite(p.accuracy) && p.accuracy >= 0 && p.accuracy <= 20));
    if (!valid) { flush(); continue; }
    const seconds = (b.t - a.t) / 1000, meters = distance(a, b);
    if (seconds < .25 || seconds > 15 || meters < 2 || meters > 150 || meters / seconds < 1.5 || meters / seconds > 60) { flush(); continue; }
    const prev = run.at(-1);
    if (prev && dotDirection(xy(prev[0], a), xy(prev[1], a), xy(a, a), xy(b, a)) < .5) flush();
    run.push([a, b]); runLength += meters;
  }
  flush();
  return pairs;
}
const highway = /^(residential|tertiary|secondary|primary|trunk|motorway|unclassified|living_street|service)(_link)?$/;
export function segmentsFromOsm(doc: any, bounds: Bounds): Segment[] {
  if (!Array.isArray(doc?.elements) || doc.remark) throw new Error("The road provider returned an incomplete result.");
  const found = new Map<string, Segment>();
  for (const way of doc.elements) {
    if (way.type !== "way" || !highway.test(way.tags?.highway ?? "") || way.tags?.access === "private" ||
      way.tags?.access === "no" || way.tags?.motor_vehicle === "no" || way.tags?.motorcycle === "no" || way.tags?.area === "yes") continue;
    if (!Array.isArray(way.geometry) || !Array.isArray(way.nodes) || way.geometry.length !== way.nodes.length) continue;
    for (let i = 1; i < way.geometry.length; i++) {
      let a = { lat: way.geometry[i - 1]?.lat, lng: way.geometry[i - 1]?.lon };
      let b = { lat: way.geometry[i]?.lat, lng: way.geometry[i]?.lon };
      if (!validPoint(a) || !validPoint(b)) continue;
      if (Math.max(a.lat, b.lat) < bounds.south || Math.min(a.lat, b.lat) > bounds.north ||
        Math.max(a.lng, b.lng) < bounds.west || Math.min(a.lng, b.lng) > bounds.east) continue;
      let na = String(way.nodes[i - 1]), nb = String(way.nodes[i]);
      if (!/^\d+$/.test(na) || !/^\d+$/.test(nb) || na === nb) continue;
      if (na > nb) { [na, nb] = [nb, na]; [a, b] = [b, a]; }
      const edge = `osm:${na}:${nb}`, length = distance(a, b);
      if (length < .5 || length > 20000) continue;
      // Canonical undirected node-pair IDs survive OSM way splits and reverse travel.
      // Short fixed fractions avoid awarding a long rural edge after only a short visit.
      const count = Math.ceil(length / 25);
      for (let j = 0; j < count; j++) {
        const at = (f: number) => ({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f });
        const id = `${edge}:${j}`;
        found.set(id, { id, edge_id: edge, node_a: na, node_b: nb, name: String(way.tags.name || way.tags.ref || way.tags.highway).slice(0, 160),
          length_m: length / count, a: at(j / count), b: at((j + 1) / count) });
        if (found.size > 12000) throw new Error("This road area is too dense. Try a nearby smaller area later.");
      }
    }
  }
  return [...found.values()];
}
export function tileFor(p: Point) {
  const y = Math.min(8499, Math.floor(p.lat * 100)), x = Math.min(17999, Math.floor(p.lng * 100));
  return { id: `${y}:${x}`, bounds: { south: y / 100, west: x / 100, north: (y + 1) / 100, east: (x + 1) / 100 } };
}
export function routeTiles(pairs: [Fix, Fix][]) {
  const tiles = new Map<string, ReturnType<typeof tileFor>>();
  for (const pair of pairs) for (const p of pair) { const tile = tileFor(p); tiles.set(tile.id, tile); }
  return [...tiles.values()];
}
/** Prevent re-credit when OSM inserts a node or resplits an already traveled edge. */
export function novelLength(segment: Segment, history: { a: Point; b: Point }[]) {
  const origin = segment.a, a = xy(segment.a, origin), b = xy(segment.b, origin);
  const dx = b.x-a.x, dy = b.y-a.y, square = dx*dx+dy*dy;
  if (!square) return 0;
  const intervals: [number, number][] = [];
  for (const old of history) {
    const c = xy(old.a, origin), d = xy(old.b, origin);
    if (Math.abs(dotDirection(a,b,c,d)) < .995) continue;
    // Only virtually coincident centerlines, never a broad nearest-road buffer.
    const lateral = (p: XY) => Math.abs(dx*p.y-dy*p.x)/Math.sqrt(square);
    if (lateral(c)>2 || lateral(d)>2) continue;
    const project = (p: XY) => (p.x*dx+p.y*dy)/square;
    const x = project(c), y = project(d), start = Math.max(0,Math.min(x,y)), end = Math.min(1,Math.max(x,y));
    if (end>start) intervals.push([start,end]);
  }
  let covered = 0, end = 0;
  for (const [a,b] of intervals.sort((a,b)=>a[0]-b[0])) {
    covered += Math.max(0,b-Math.max(a,end)); end = Math.max(end,b);
  }
  const meters = segment.length_m*Math.max(0,1-covered);
  return meters < .01 ? 0 : meters;
}
export function matchSegments(pairs: [Fix, Fix][], segments: Segment[]): Segment[] {
  if (!segments.length || !pairs.length) return [];
  const origin = segments[0].a;
  const indexed = segments.map(s => ({ s, a: xy(s.a, origin), b: xy(s.b, origin) }));
  const grid = new Map<string, typeof indexed>();
  for (const edge of indexed) {
    for (let x = Math.floor((Math.min(edge.a.x, edge.b.x) - 12) / 50); x <= Math.floor((Math.max(edge.a.x, edge.b.x) + 12) / 50); x++)
      for (let y = Math.floor((Math.min(edge.a.y, edge.b.y) - 12) / 50); y <= Math.floor((Math.max(edge.a.y, edge.b.y) + 12) / 50); y++) {
        const key = `${x}:${y}`, cell = grid.get(key) ?? []; cell.push(edge); grid.set(key, cell);
      }
  }
  const coverage = new Map<string, [number, number][]>();
  const add = (id: string, a: number, b: number) => {
    const intervals = coverage.get(id) ?? []; intervals.push([Math.min(a, b), Math.max(a, b)]); coverage.set(id, intervals);
  };
  const commonNode = (a: Segment, b: Segment) =>
    a.node_a === b.node_a || a.node_a === b.node_b || a.node_b === b.node_a || a.node_b === b.node_b;
  for (const [from, to] of pairs) {
    const a = xy(from, origin), b = xy(to, origin), steps = Math.ceil(distance(from, to) / 4);
    let previous: { edge: typeof indexed[number]; t: number } | undefined;
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps };
      const candidates = (grid.get(`${Math.floor(p.x / 50)}:${Math.floor(p.y / 50)}`) ?? []).flatMap(edge => {
        if (Math.abs(dotDirection(a, b, edge.a, edge.b)) < Math.cos(25 * rad)) return [];
        const dx = edge.b.x - edge.a.x, dy = edge.b.y - edge.a.y;
        const t = Math.max(0, Math.min(1, ((p.x - edge.a.x) * dx + (p.y - edge.a.y) * dy) / (dx * dx + dy * dy)));
        const d = Math.hypot(p.x - edge.a.x - t * dx, p.y - edge.a.y - t * dy);
        return d <= 35 ? [{ edge, t, d }] : [];
      }).sort((x, y) => x.d - y.d);
      const best = candidates[0];
      if (!best || best.d > 10) { previous = undefined; continue; }
      const alternative = candidates.find(c => c.edge.s.edge_id !== best.edge.s.edge_id &&
        !(commonNode(c.edge.s, best.edge.s) && Math.abs(dotDirection(c.edge.a, c.edge.b, best.edge.a, best.edge.b)) > .995));
      const uncertainty = Math.max(6, from.accuracy ?? 20, to.accuracy ?? 20);
      if (alternative && alternative.d - best.d <= uncertainty) { previous = undefined; continue; }
      if (previous) {
        if (previous.edge.s.id === best.edge.s.id) add(best.edge.s.id, previous.t, best.t);
        else if (previous.edge.s.edge_id === best.edge.s.edge_id || commonNode(previous.edge.s, best.edge.s)) {
          const endpoint = Math.hypot(previous.edge.b.x - best.edge.a.x, previous.edge.b.y - best.edge.a.y) < .1 ? [1, 0] :
            Math.hypot(previous.edge.a.x - best.edge.b.x, previous.edge.a.y - best.edge.b.y) < .1 ? [0, 1] :
            Math.hypot(previous.edge.a.x - best.edge.a.x, previous.edge.a.y - best.edge.a.y) < .1 ? [0, 0] :
            Math.hypot(previous.edge.b.x - best.edge.b.x, previous.edge.b.y - best.edge.b.y) < .1 ? [1, 1] : null;
          if (endpoint) { add(previous.edge.s.id, previous.t, endpoint[0]); add(best.edge.s.id, endpoint[1], best.t); }
        }
      }
      previous = best;
    }
  }
  return segments.filter(s => {
    const intervals = (coverage.get(s.id) ?? []).sort((a, b) => a[0] - b[0]);
    if (!intervals.length || intervals[0][0] > .06) return false;
    let end = intervals[0][1];
    for (const [a, b] of intervals.slice(1)) { if (a > end + .02) return false; end = Math.max(end, b); }
    return end >= .94;
  });
}
