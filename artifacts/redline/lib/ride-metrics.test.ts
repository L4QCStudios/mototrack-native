import assert from 'node:assert/strict';
import test from 'node:test';
import { averageMph, formatRideTime, formatSpeed, mphFromMps, periodAverageMph } from './ride-metrics';
import { ingest, newDraft, recordedPeakMph, type Fix } from './recording/model';

test('speed calculations preserve precision and convert GPS metres/second to international mph', () => {
  assert.equal(mphFromMps(26.8224), 60);
  assert.equal(mphFromMps(100.584), 225);
  const average = averageMph(3.5242413335103087, 847)!;
  assert.ok(Math.abs(average - 14.979065880327166) < 1e-12);
  assert.notEqual(average, Math.round(average));
  assert.equal(averageMph(0, 120), 0);
  for (const invalid of [null, undefined, NaN, Infinity, -1]) {
    assert.equal(averageMph(1, invalid), null);
    assert.equal(averageMph(invalid, 120), null);
  }
  assert.equal(averageMph(1, 0), null);
});
test('period averages weight recording time and do not mix incomplete ride measurements', () => {
  const rides = [{ distance_mi: 60, duration_min: 60 }, { distance_mi: 10, duration_min: 30 }];
  assert.ok(Math.abs(periodAverageMph(rides)! - 46.666666666666664) < 1e-12);
  assert.notEqual(periodAverageMph(rides), (60 + 20) / 2);
  const before = JSON.stringify(rides);
  assert.equal(periodAverageMph([...rides, { distance_mi: 1000 }, { duration_min: 1000 },
    { distance_mi: 1000, duration_min: 0 }, { distance_mi: -1, duration_min: 2 }]), periodAverageMph(rides));
  assert.equal(JSON.stringify(rides), before);
  assert.equal(periodAverageMph([{ distance_mi: 0, duration_min: 5 }]), 0);
  assert.equal(periodAverageMph([]), null);
});
test('presentation keeps seconds, rolls over correctly, and distinguishes missing values from zero', () => {
  assert.equal(formatRideTime(847 / 60), '14:07');
  assert.equal(formatRideTime(59.999), '1:00:00');
  assert.equal(formatRideTime(70), '1:10:00');
  assert.equal(formatRideTime(0), '0:00');
  assert.equal(formatRideTime(1.45), '1:27');
  assert.equal(formatRideTime(1, true), '~1m');
  assert.equal(formatRideTime(null, true), 'N/A');
  assert.equal(formatSpeed(33.142448103078024), '33.1');
  assert.equal(formatSpeed(0), '0.0');
  for (const invalid of [undefined, null, NaN, Infinity, -1]) {
    assert.equal(formatRideTime(invalid), 'N/A');
    assert.equal(formatSpeed(invalid), 'N/A');
  }
});
const start = 1_000_000;
const sample = (t: number, speed?: number | null): Fix => ({
  timestamp: start + t, coords: { latitude: t / 10_000_000, longitude: 0, accuracy: 5, speed },
});
test('missing or invalid sensor speeds never become a measured zero, even with a moving route', () => {
  for (const speed of [undefined, null, -1, NaN, Infinity, 101]) {
    const result = ingest(newDraft('fixture', 'no-speed', start, 'background'),
      [sample(0, speed), sample(2000, speed)], start + 2000).draft;
    assert.ok(result.distance > 0);
    assert.equal(recordedPeakMph(result), null);
  }
});
test('measured zero and decimal peaks survive JSON recovery and subsequent missing readings', () => {
  let draft = ingest(newDraft('fixture', 'speed', start, 'background'), [sample(0, 0)], start).draft;
  assert.equal(recordedPeakMph(draft), 0);
  draft = ingest(draft, [sample(2000, 14.815)], start + 2000).draft;
  const peak = mphFromMps(14.815);
  assert.equal(recordedPeakMph(draft), peak);
  draft = ingest(JSON.parse(JSON.stringify(draft)), [sample(4000, null)], start + 4000).draft;
  assert.equal(recordedPeakMph(draft), peak);
  assert.equal(draft.lastSample?.speed, undefined);
});
test('old drafts remain readable without rewriting their data or inventing speed readings', () => {
  const old = { ...newDraft('fixture', 'old', start, 'foreground'), hasSpeedSamples: undefined };
  const before = JSON.stringify(old);
  assert.equal(recordedPeakMph(old), null);
  assert.equal(recordedPeakMph({ ...old, maxSpeed: 25.123 }), 25.123);
  assert.equal(recordedPeakMph({ ...old, lastSample: { lat: 0, lng: 0, t: start, speed: 0 } }), 0);
  assert.equal(JSON.stringify(old), before);
});
