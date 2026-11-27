import assert from "node:assert/strict";
import { test } from "node:test";
import { adult, compareRides, edgeHits, metrics, outside, overview, safeMatchingPoints, sharedLine, simplify, validPoints, type Point } from "./geometry";
const start = Date.UTC(2026, 0, 1);
test("simplification never draws a shortcut across a privacy zone", () => {
  for (const radius_m of [200, 300, 400, 500]) for (const lat of [20.002, 40.003, 60.007]) {
    const zone = { lat, lng: -105.001, radius_m };
    const points = Array.from({ length: 121 }, (_, i) => {
      const angle = i * Math.PI / 60, radius = radius_m + 60.5;
      return { lat: lat + Math.sin(angle) * radius / 111195, lng: zone.lng + Math.cos(angle) * radius / (111195 * Math.cos(lat * Math.PI / 180)) };
    });
    const line = sharedLine(points, [zone]);
    for (let i = 1; i < line.length; i++) if (!line[i]!.breakBefore) assert.equal(edgeHits(line[i - 1]!, line[i]!, zone), false);
  }
});
function route(seconds = 660, offset = 0): Point[] {
  return Array.from({ length: seconds / 2 + 1 }, (_, i) => ({ lat: 40 + i * 30 / 111195, lng: -105 + offset, t: start + i * 2000, accuracy: 5, speed: 15, heading: 0 }));
}
test("social eligibility is derived from distance, duration and average, independently of credits", () => {
  assert.equal(metrics(route()).eligible, true);
  assert.equal(metrics(route(60)).eligible, false);
  const slow = route().map((p, i) => ({ ...p, lat: 40 + i / 111195 }));
  assert.equal(metrics(slow).eligible, false);
});
test("ten-minute overlap is inclusive and sixty-degree direction tolerance rejects mismatched movement", () => {
  assert.equal(compareRides(route(598), route(598)).group, false);
  assert.equal(compareRides(route(600), route(600)).group, true);
  const circle = (phase: number): Point[] => Array.from({ length: 331 }, (_, i) => ({
    lat: 40 + 40 * Math.sin(i * .2 + phase) / 111195,
    lng: -105 + 40 * Math.cos(i * .2 + phase) / (111195 * Math.cos(40 * Math.PI / 180)),
    t: start + i * 2000, accuracy: 5,
  }));
  assert.equal(compareRides(circle(0), circle(59 * Math.PI / 180)).group, true);
  assert.equal(compareRides(circle(0), circle(61 * Math.PI / 180)).group, false);
});
test("seventy percent of the full overlap must be together, including unknown transition seconds", () => {
  const a = route(1000);
  const drifting = (lastTogether: number) => a.map((p, i) => ({
    ...p, lng: i > lastTogether ? p.lng + .005 : p.lng,
    ...(i === lastTogether + 1 ? { breakBefore: true } : {}),
  }));
  assert.equal(compareRides(a, drifting(350)).group, true);
  assert.equal(compareRides(a, drifting(349)).group, false);
});
test("one-second interpolation finds ten-minute, same-direction shared rides", () => {
  const result = compareRides(route(), route(660, .0003));
  assert.equal(result.group, true); assert.equal(result.overlap, 660); assert.ok(result.together >= 650);
});
test("short, opposite-direction passes count without becoming a group", () => {
  const a = route(), b = [...a].reverse().map((p, i) => ({ ...p, t: start + i * 2000 }));
  const result = compareRides(a, b);
  assert.equal(result.group, false); assert.ok(result.encounter); assert.ok(result.together < 5);
});
test("old 15-minute proximity and parallel but distant roads are not passes", () => {
  assert.equal(compareRides(route(), route().map(p => ({ ...p, t: p.t + 900000 }))).encounter, null);
  assert.equal(compareRides(route(), route(660, .002)).encounter, null);
});
test("unknown gaps and pauses never get interpolated into together time", () => {
  const a = route(), b = a.filter((_, i) => i < 90 || i > 240);
  assert.equal(compareRides(a, b).group, false);
  assert.equal(compareRides(a, [a[0]!, { ...a.at(-1)!, breakBefore: true }]).encounter, null);
});
test("accuracy cutoff is 50 metres and native timestamps, speed and heading survive", () => {
  const points = validPoints([{ lat: 40, lng: -105, t: start, accuracy: 50, speed: 15, heading: 42 },
    { lat: 40.0001, lng: -105, t: start + 2000, accuracy: 51 }], start + 10000);
  assert.equal(points.length, 1); assert.equal(points[0]!.heading, 42); assert.equal(points[0]!.speed, 15);
  assert.equal(safeMatchingPoints([{ lat: 40, lng: -105, t: start }], []).length, 0);
});
test("zone interiors and edges crossing a zone are omitted, with an explicit gap", () => {
  const zone = { lat: 40, lng: -105, radius_m: 200 };
  const a = { lat: 39.997, lng: -105 }, b = { lat: 40.003, lng: -105 };
  assert.ok(edgeHits(a, b, zone));
  assert.equal(outside([a, b], [zone])[1]!.breakBefore, true);
  const line = sharedLine(route(), [zone]);
  for (const p of line) assert.deepEqual(Object.keys(p).filter(k => !["lat", "lng", "breakBefore"].includes(k)), []);
  for (let i = 1; i < line.length; i++) if (!line[i]!.breakBefore) assert.equal(edgeHits(line[i - 1]!, line[i]!, zone), false);
});
test("display limits cannot bridge a skipped pause or recurse forever on many segments", () => {
  const many = Array.from({ length: 5000 }, (_, i) => ({ lat: i / 10000, lng: 0, breakBefore: true }));
  assert.ok(simplify(many).length <= 3000);
  assert.ok(overview(many).every(p => p.breakBefore));
});
test("18th birthday is checked server-side in UTC; unknown and invalid dates are excluded", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  assert.ok(adult("2008-01-01", now)); assert.equal(adult("2008-01-02", now), false);
  assert.equal(adult(null, now), false); assert.equal(adult("2000-02-31", now), false);
});
test("zone geometry remains safe at the antimeridian", () => {
  assert.ok(edgeHits({ lat: 0, lng: 179.997 }, { lat: 0, lng: -179.997 }, { lat: 0, lng: 180, radius_m: 200 }));
  assert.equal(edgeHits({ lat: 0, lng: 179.997 }, { lat: 0, lng: -179.997 }, { lat: 0, lng: 0, radius_m: 200 }), false);
});
