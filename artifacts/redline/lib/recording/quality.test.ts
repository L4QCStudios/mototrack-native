import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ingest, newDraft, type Fix } from './model';
const start = 1_000_000;
const fix = (i: number, accuracy: number | null | undefined = 5): Fix => ({
  timestamp: start + i * 2000, coords: { latitude: i * .0001, longitude: 0, accuracy, speed: 15, heading: 90 },
});
test('unknown, nonfinite and worse-than-50m accuracy never enters a recorded route', () => {
  const bad = [fix(0, null), { ...fix(1), coords: { latitude: .0001, longitude: 0 } }, fix(2, NaN), fix(3, 51)];
  const result = ingest(newDraft('fixture', 'accuracy', start, 'background'), [...bad, fix(4, 50), fix(5, 5)], start + 10000);
  assert.deepEqual(result.append.map(p => p.accuracy), [50, 5]);
  assert.equal(result.draft.pointCount, 2);
});
test('valid stationary samples are retained without inflating distance or discard anchors', () => {
  const stationary = Array.from({ length: 6 }, (_, i) => ({ ...fix(i), coords: { ...fix(i).coords, latitude: 0, speed: 0 } }));
  const result = ingest(newDraft('fixture', 'stationary', start, 'background'), stationary, start + 10000);
  assert.equal(result.draft.pointCount, 6); assert.equal(result.append.length, 6);
  assert.equal(result.draft.metricPointCount, 1); assert.equal(result.draft.distance, 0);
});
