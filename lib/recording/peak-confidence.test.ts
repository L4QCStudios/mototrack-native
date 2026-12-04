import assert from 'node:assert/strict';
import test from 'node:test';
import { averageMph, mphFromMps } from '../ride-metrics';
import { halt, ingest, newDraft, recordedPeakMph, type Fix } from './model';
import { peakConfidence, peakConfidenceMessage } from './peak-confidence';

const start = 1_000_000.125;
function record(speeds: (number | null | undefined)[], accuracies: number[] = []) {
  const fixes: Fix[] = speeds.map((speed, i) => ({
    timestamp: start + i * 2000,
    coords: { latitude: i / 10000, longitude: 0, accuracy: accuracies[i] ?? 5, speed },
  }));
  return ingest(newDraft('fixture', 'peak', start, 'foreground'), fixes, start + speeds.length * 2000);
}
test('an isolated accepted spike is warned about without changing the peak or raw speeds', () => {
  const { draft, append } = record([20, 80, 20]);
  const before = JSON.stringify({ draft, append });
  assert.equal(recordedPeakMph(draft), mphFromMps(80));
  assert.equal(peakConfidence(recordedPeakMph(draft), append), 'isolated');
  assert.match(peakConfidenceMessage('isolated')!, /may be inaccurate/);
  assert.deepEqual(append.map(p => p.speed), [20, 80, 20]);
  assert.equal(JSON.stringify({ draft, append }), before);
});
test('a genuine brief acceleration is supported without smoothing away its single highest reading', () => {
  const { draft, append } = record([25, 30, 25]);
  assert.equal(peakConfidence(recordedPeakMph(draft), append), 'supported');
  assert.equal(recordedPeakMph(draft), mphFromMps(30));
  assert.deepEqual(append.map(p => p.speed), [25, 30, 25]);
  assert.equal(peakConfidenceMessage('supported'), null);
});
test('accepted but poor-quality peak readings get a warning, even if repeated', () => {
  const { draft, append } = record([25, 30, 30, 25], [5, 40, 40, 5]);
  assert.equal(peakConfidence(recordedPeakMph(draft), append), 'poor-quality');
  assert.match(peakConfidenceMessage('poor-quality')!, /location accuracy/);
  assert.equal(recordedPeakMph(draft), mphFromMps(30));
  assert.equal(append[1]!.accuracy, 40);
  assert.equal(peakConfidence(mphFromMps(30), [{ ...append[1]!, accuracy: undefined }]), 'poor-quality');
});
test('stationary zero remains a measurement, distinct from unavailable native speeds', () => {
  const stationary = record([0]);
  assert.equal(recordedPeakMph(stationary.draft), 0);
  assert.equal(peakConfidence(0, stationary.append), 'supported');
  for (const speed of [undefined, null, -1, NaN, Infinity, 101]) {
    const { draft, append } = record([speed, speed]);
    assert.equal(recordedPeakMph(draft), null);
    assert.equal(peakConfidence(recordedPeakMph(draft), append), 'unavailable');
    assert.equal(peakConfidenceMessage('unavailable'), null);
  }
});
test('historical, expired, and privacy-limited data remain unchanged with unknown confidence', () => {
  for (const points of [undefined, [], [{ lat: 0, lng: 0, t: start }]]) {
    const before = JSON.stringify(points);
    assert.equal(peakConfidence(80, points), 'unknown');
    assert.equal(JSON.stringify(points), before);
  }
  assert.match(peakConfidenceMessage('unknown')!, /not available in this view/);
});
test('corroboration cannot cross a pause, time gap, duplicate timestamp, or missing speed', () => {
  const { append } = record([30, 30]);
  const peak = mphFromMps(30);
  assert.equal(peakConfidence(peak, [{ ...append[0]!, breakBefore: true }, { ...append[1]!, breakBefore: true }]), 'isolated');
  assert.equal(peakConfidence(peak, [append[0]!, { ...append[1]!, t: start + 7000 }]), 'isolated');
  assert.equal(peakConfidence(peak, [append[0]!, { ...append[1]!, t: start }]), 'isolated');
  const missing = record([30, undefined, 30]);
  assert.equal(peakConfidence(peak, missing.append), 'isolated');
});
test('support on either side or a later corroborated equal peak resolves the warning', () => {
  for (const speeds of [[25, 30], [30, 25], [10, 30, 10, 25, 30]]) {
    const { draft, append } = record(speeds);
    assert.equal(peakConfidence(recordedPeakMph(draft), append), 'supported');
    assert.equal(peakConfidence(recordedPeakMph(draft), [...append].reverse()), 'supported');
  }
});
test('quality and acceleration boundaries are deterministic and the recorder keeps existing rejection rules', () => {
  const good = record([25, 30], [25, 25]);
  assert.equal(peakConfidence(recordedPeakMph(good.draft), good.append), 'supported');
  const poor = record([25, 30], [25.01, 25.01]);
  assert.equal(peakConfidence(recordedPeakMph(poor.draft), poor.append), 'poor-quality');
  const rejected = record([101, 30, 20], [5, 51, 5]);
  assert.equal(rejected.append.length, 2);
  assert.equal(recordedPeakMph(rejected.draft), mphFromMps(20));
  const sharp = record([30, 40]);
  assert.equal(peakConfidence(mphFromMps(40), [sharp.append[0]!, { ...sharp.append[1]!, t: start + 1000 }]), 'isolated');
});
test('batch delivery, recovery and stop timing do not alter raw data, average or peak', () => {
  const { draft, append } = record([25, 30, 25]);
  const recovered = JSON.parse(JSON.stringify({ draft, append }));
  const finished = halt(recovered.draft, start + 10000, 'finished');
  const before = JSON.stringify(finished);
  assert.equal(peakConfidence(recordedPeakMph(finished), recovered.append), 'supported');
  assert.equal(averageMph(finished.distance, finished.activeMs / 1000), finished.distance * 3600 / 10);
  assert.equal(JSON.stringify(finished), before);
});
