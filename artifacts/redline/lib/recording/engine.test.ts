import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RecordingEngine } from './engine';
import { defaultDetails, elapsedSeconds, type Draft, type Fix, type RecordingRepository } from './model';
import type { GeoPt } from '../types';
import { models } from '../../../api-server/src/lib/redline-models';

class MemoryJournal implements RecordingRepository {
  owner: string | null = null;
  drafts = new Map<string, Draft>();
  routes = new Map<string, GeoPt[]>();
  failNextWrite = false;
  async activeOwner() { return this.owner; }
  async activate(owner: string | null) { this.owner = owner; }
  async read(owner: string) { return structuredClone(this.drafts.get(owner) ?? null); }
  async points(owner: string, id: string, after = 0) { return structuredClone(this.routes.get(owner + id)?.slice(after) ?? []); }
  async write(draft: Draft, append: GeoPt[], revision: number | null) {
    if (this.failNextWrite) { this.failNextWrite = false; throw new Error('Disk full'); }
    assert.equal(this.drafts.get(draft.owner)?.revision ?? null, revision);
    this.drafts.set(draft.owner, structuredClone(draft));
    const key = draft.owner + draft.id;
    this.routes.set(key, [...(this.routes.get(key) ?? []), ...structuredClone(append)]);
  }
  async remove(owner: string, id: string) { if (this.drafts.get(owner)?.id === id) this.drafts.delete(owner); this.routes.delete(owner + id); }
}
const fix = (timestamp: number, latitude = 40, extra = {}): Fix => ({
  timestamp, coords: { latitude, longitude: -105, accuracy: 5, speed: 10, ...extra },
});
async function setup() {
  let now = 1_000_000;
  const journal = new MemoryJournal();
  const engine = new RecordingEngine(journal, () => now);
  await engine.select('alice');
  await engine.start('alice', 'stable-key', 'background', defaultDetails());
  return { journal, engine, time: (value: number) => { now = value; }, draft: async () => (await journal.read('alice'))! };
}

test('active duration uses wall-clock intervals, not the number of JS timer ticks', async () => {
  const { engine, draft, time } = await setup();
  time(1_600_000);
  assert.equal(elapsedSeconds(await draft(), 1_600_000), 600);
  await engine.pause('alice', 'stable-key');
  assert.equal(elapsedSeconds(await draft(), 9_000_000), 600);
  time(1_900_000);
  await engine.resume('alice', 'stable-key', 'background');
  time(2_000_000);
  await engine.finish('alice', 'stable-key');
  assert.equal(elapsedSeconds(await draft(), 8_000_000), 700);
  await engine.finish('alice', 'stable-key');
  assert.equal(elapsedSeconds(await draft(), 8_000_000), 700);
});

test('batched fixes retain native timestamps, sort, deduplicate, and reject bad accuracy', async () => {
  const { engine, journal, draft, time } = await setup();
  time(1_100_000);
  await engine.accept([fix(1_003_000, 40.0002), fix(1_001_000), fix(1_002_000, 40.0001), fix(1_002_000, 40.0001)]);
  await engine.accept([fix(1_002_000), fix(1_004_000, 40.0003, { accuracy: 1000 }), fix(1_999_000), fix(NaN), fix(1_004_000, 100)]);
  assert.deepEqual((await journal.points('alice', 'stable-key')).map(p => p.t), [1_001_000, 1_002_000, 1_003_000]);
  assert.equal((await draft()).pointCount, 3);
  assert.ok((await draft()).distance > 0);
});

test('pause/resume never counts or draws travel across a paused interval', async () => {
  const { engine, journal, draft, time } = await setup();
  time(1_010_000);
  await engine.accept([fix(1_001_000), fix(1_002_000, 40.0001)]);
  const distance = (await draft()).distance;
  await engine.pause('alice', 'stable-key');
  await engine.accept([fix(1_020_000, 41)]);
  time(1_030_000);
  await engine.resume('alice', 'stable-key', 'background');
  time(1_040_000);
  await engine.accept([fix(1_020_000, 41), fix(1_031_000, 41), fix(1_032_000, 41.0001)]);
  const route = await journal.points('alice', 'stable-key');
  assert.equal(route.length, 4);
  assert.equal(route[2].breakBefore, true);
  assert.ok(Math.abs((await draft()).distance - 2 * distance) < 0.00001);
});

test('a long GPS interruption starts a segment instead of inventing distance', async () => {
  const { engine, journal, draft, time } = await setup();
  time(1_300_000);
  await engine.accept([fix(1_001_000), fix(1_250_000, 42)]);
  assert.equal((await draft()).distance, 0);
  assert.equal((await journal.points('alice', 'stable-key'))[1].breakBefore, true);
});

test('relaunch recovers a stopped ride as paused at its last known fix', async () => {
  const { engine, journal, time } = await setup();
  time(1_020_000);
  await engine.accept([fix(1_010_000)]);
  const restored = new RecordingEngine(journal, () => 5_000_000);
  const draft = (await restored.select('alice', false))!;
  assert.equal(draft.status, 'paused');
  assert.equal(elapsedSeconds(draft, 5_000_000), 10);
  assert.match(draft.interruption!, /interrupted/);
  assert.equal(draft.id, 'stable-key');
  assert.equal((await journal.points('alice', 'stable-key')).length, 1);
});

test('reattaching to a running native service keeps the existing session without restarting it', async () => {
  const { journal } = await setup();
  const restored = new RecordingEngine(journal, () => 1_300_000);
  const draft = (await restored.select('alice', true))!;
  assert.equal(draft.status, 'recording');
  assert.equal(draft.id, 'stable-key');
  assert.equal(elapsedSeconds(draft, 1_300_000), 300);
});

test('switching accounts pauses the old ride and isolates routes and controls', async () => {
  const { engine, journal, time } = await setup();
  time(1_005_000);
  await engine.accept([fix(1_001_000)]);
  assert.equal(await engine.select('bob'), null);
  assert.equal((await journal.read('alice'))?.status, 'paused');
  await assert.rejects(engine.resume('alice', 'stable-key', 'background'), /rider changed/);
  await assert.rejects(engine.clear('bob', 'stable-key'), /no longer active/);
  await engine.accept([fix(1_006_000)]);
  assert.equal((await journal.points('alice', 'stable-key')).length, 1);
  assert.equal((await journal.points('bob', 'stable-key')).length, 0);
  assert.equal((await engine.select('alice'))?.id, 'stable-key');
});

test('sign-out prevents headless callbacks from capturing further fixes', async () => {
  const { engine, journal, time } = await setup();
  time(1_010_000);
  await engine.accept([fix(1_001_000)]);
  await engine.select(null);
  await engine.accept([fix(1_005_000, 40.0001)]);
  assert.equal((await journal.points('alice', 'stable-key')).length, 1);
  assert.equal((await journal.read('alice'))?.status, 'paused');
  assert.equal(await journal.activeOwner(), null);
});

test('details and visibility survive recovery and the first save payload stays stable', async () => {
  const { engine, journal, time } = await setup();
  await Promise.all([
    engine.details('alice', 'stable-key', { title: 'Pocket ride' }),
    engine.details('alice', 'stable-key', { visibility: 'private', notes: 'Keep me', photos: ['/api/redline/media/owned'] }),
  ]);
  time(1_090_000);
  await engine.finish('alice', 'stable-key');
  const saved = await engine.prepareSave('alice', 'stable-key', { distance_mi: 1 });
  assert.equal(saved.savePayload?.idempotency_key, 'stable-key');
  assert.equal(saved.savePayload?.visibility, 'private');
  assert.equal(saved.savePayload?.title, 'Pocket ride');
  const restored = new RecordingEngine(journal, () => 5_000_000);
  assert.equal((await restored.select('alice'))?.details.notes, 'Keep me');
  const retry = await restored.prepareSave('alice', 'stable-key', { distance_mi: 200, visibility: 'public' });
  assert.deepEqual(retry.savePayload, saved.savePayload);
  await assert.rejects(restored.details('alice', 'stable-key', { visibility: 'public' }), /Retry the original save/);
  await assert.rejects(restored.start('alice', 'other-key', 'background', defaultDetails()), /existing ride/);
});

test('failed journal writes do not partially append points and can be retried', async () => {
  const { engine, journal, draft, time } = await setup();
  time(1_010_000);
  journal.failNextWrite = true;
  await assert.rejects(engine.accept([fix(1_001_000)]), /Disk full/);
  assert.equal((await draft()).pointCount, 0);
  assert.equal((await journal.points('alice', 'stable-key')).length, 0);
  await engine.accept([fix(1_001_000)]);
  assert.equal((await draft()).pointCount, 1);
});

test('serialized callbacks cannot append after pause/finish or clear an unrelated draft', async () => {
  const { engine, journal, time } = await setup();
  time(1_010_000);
  await Promise.all([engine.accept([fix(1_001_000)]), engine.pause('alice', 'stable-key'), engine.accept([fix(1_002_000, 40.0001)])]);
  await engine.finish('alice', 'stable-key');
  await engine.accept([fix(1_003_000, 40.0002)]);
  assert.equal((await journal.points('alice', 'stable-key')).length, 1);
  await assert.rejects(engine.clear('alice', 'wrong-id'), /no longer active/);
  await engine.clear('alice', 'stable-key');
  assert.equal(await journal.read('alice'), null);
  assert.deepEqual(await journal.points('alice', 'stable-key'), []);
});

test('recording must stop before draft deletion; finishing does not delete the track', async () => {
  const { engine, draft } = await setup();
  await assert.rejects(engine.clear('alice', 'stable-key'), /Stop recording/);
  await engine.finish('alice', 'stable-key');
  assert.equal((await draft()).status, 'finished');
});

test('the API preserves route and display segment breaks without changing ownership', () => {
  const parsed = models.Ride.schema.parse({
    title: 'Segmented ride', ride_date: '2026-11-27', created_by_id: 'not-trusted',
    trace: [{ x: 0, y: 0 }, { x: 1, y: 1, breakBefore: true }],
    route_points: [{ lat: 40, lng: -105, t: 1000, breakBefore: true }],
  });
  assert.equal(parsed.trace?.[1].breakBefore, true);
  assert.equal(parsed.route_points?.[0].breakBefore, true);
  assert.equal('created_by_id' in parsed, false);
});

test('point capacity stops capture without silently exceeding the savable route limit', async () => {
  const { engine, journal, draft, time } = await setup();
  const current = await draft();
  await journal.write({ ...current, revision: 1, pointCount: 100000 }, [], current.revision);
  time(1_010_000);
  await assert.rejects(engine.accept([fix(1_001_000)]), /point limit/);
  assert.equal((await draft()).pointCount, 100000);
  await engine.pause('alice', 'stable-key');
  assert.equal((await draft()).status, 'paused');
});
