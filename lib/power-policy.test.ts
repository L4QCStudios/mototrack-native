import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowancePollInterval, bindNativeQueryFocus, RECORDING_POWER,
  shouldRefreshRecordingUI, startRecordingClock,
} from './power-policy';
import { elapsedSeconds, ingest, newDraft, type Fix } from './recording/model';

class Activity {
  listeners = new Set<(state: string) => void>();
  constructor(public currentState: string | null = 'active') {}
  addEventListener(_event: 'change', listener: (state: string) => void) {
    this.listeners.add(listener);
    return { remove: () => { this.listeners.delete(listener); } };
  }
  change(state: string) {
    this.currentState = state;
    this.listeners.forEach(listener => listener(state));
  }
}

test('idle, paused and finished recordings have no display timer or activity subscription', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  for (const status of ['idle', 'paused', 'finished'] as const) {
    const activity = new Activity();
    let ticks = 0;
    const stop = startRecordingClock(activity, status, () => ticks++);
    t.mock.timers.tick(60000);
    assert.equal(ticks, 0);
    assert.equal(activity.listeners.size, 0);
    stop();
  }
});

test('live display ticks stop in the pocket, restart on return and clean up fully', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const activity = new Activity();
  let ticks = 0;
  const stop = startRecordingClock(activity, 'recording', () => ticks++);
  t.after(stop);
  assert.equal(ticks, 1);
  t.mock.timers.tick(3000);
  assert.equal(ticks, 4);
  activity.change('inactive');
  activity.change('background');
  t.mock.timers.tick(60000);
  assert.equal(ticks, 4);
  activity.change('active');
  assert.equal(ticks, 5, 'refresh the displayed wall clock immediately on return');
  // Repeated active events must not accumulate intervals.
  activity.change('active');
  t.mock.timers.tick(1000);
  assert.equal(ticks, 7);
  stop();
  t.mock.timers.tick(60000);
  assert.equal(ticks, 7);
  assert.equal(activity.listeners.size, 0);
});

test('mounting a live recording while backgrounded never starts the cosmetic clock', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const activity = new Activity('background');
  let ticks = 0;
  const stop = startRecordingClock(activity, 'recording', () => ticks++);
  t.after(stop);
  t.mock.timers.tick(60000);
  assert.equal(ticks, 0);
  activity.change('active');
  assert.equal(ticks, 1);
  stop();
  activity.change('active');
  assert.equal(ticks, 1);
});

test('native query focus follows app visibility and resets on teardown', () => {
  const activity = new Activity(null);
  const focus: (boolean | undefined)[] = [];
  const stop = bindNativeQueryFocus(activity, state => focus.push(state));
  activity.change('active');
  activity.change('inactive');
  activity.change('background');
  activity.change('active');
  stop();
  assert.deepEqual(focus, [undefined, true, false, false, true, undefined]);
  assert.equal(activity.listeners.size, 0);
});

test('hidden/headless route callbacks skip UI snapshots, not durable capture', () => {
  assert.equal(shouldRefreshRecordingUI('active', 1), true);
  for (const state of [undefined, null, 'unknown', 'inactive', 'background']) {
    assert.equal(shouldRefreshRecordingUI(state, 1), false);
  }
  assert.equal(shouldRefreshRecordingUI('active', 0), false);
});

test('periodic allowance checks stop while recording or hidden, and resume afterward', () => {
  for (const status of ['idle', 'recording', 'paused', 'finished'] as const) {
    assert.equal(allowancePollInterval(false, true, status), false);
    assert.equal(allowancePollInterval(true, false, status), false);
    assert.equal(allowancePollInterval(true, true, status), status === 'recording' ? false : 15000);
  }
});

test('power settings keep fine-grained GPS and the existing durable delivery window', () => {
  assert.equal(RECORDING_POWER.androidIntervalMs, 2000);
  assert.equal(RECORDING_POWER.movementMeters, 5);
  assert.equal(RECORDING_POWER.backgroundDeliveryMs, 1000);
});

test('two-second samples and delayed delivery keep native timestamps, route points and elapsed time', () => {
  const began = 1_000_000;
  const draft = newDraft('test-rider', 'test-ride', began, 'background');
  const fixes: Fix[] = Array.from({ length: 11 }, (_, i) => ({
    timestamp: began + i * RECORDING_POWER.androidIntervalMs,
    coords: { latitude: 40 + i * 0.0001, longitude: -105, accuracy: 5, speed: 10 },
  }));
  const deliveredAt = began + 60000;
  const result = ingest(draft, [...fixes].reverse(), deliveredAt);
  assert.deepEqual(result.append.map(point => point.t), fixes.map(fix => fix.timestamp));
  assert.equal(result.draft.pointCount, fixes.length);
  assert.ok(result.draft.distance > 0);
  assert.equal(elapsedSeconds(result.draft, deliveredAt), 60, 'display ticks are not the durable clock');
  assert.equal(ingest(result.draft, fixes, deliveredAt).draft, result.draft, 'redelivery never doubles distance');
});
