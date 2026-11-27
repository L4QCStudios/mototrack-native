import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RideOutbox, type StoredUpload, type Upload, type UploadApi, type UploadStore } from './outbox-model';
class MemoryStore implements UploadStore {
  rows = new Map<string, StoredUpload>(); fail = false;
  async list(owner: string) { return [...this.rows.values()].filter(r => r.owner === owner).map(({ payload: _, ...m }) => structuredClone(m)); }
  async get(owner: string, key: string) { return structuredClone(this.rows.get(owner + key) ?? null); }
  async put(row: StoredUpload) { if (this.fail) throw new Error('Disk full'); if (!this.rows.has(row.owner + row.key)) this.rows.set(row.owner + row.key, structuredClone(row)); }
  async patch(owner: string, key: string, patch: Partial<Upload>) { const row = this.rows.get(owner + key); if (row) { Object.assign(row, patch); if (patch.state === 'synced') row.payload = {}; } }
  async forget(owner: string, key: string) { this.rows.delete(owner + key); }
  async clearOwner(owner: string) { for (const [k, row] of this.rows) if (row.owner === owner) this.rows.delete(k); }
  async expire(owner: string, before: number) { for (const row of this.rows.values()) if (row.owner === owner && row.endedAt < before) { row.state = 'expired'; row.payload = {}; } }
}
const now = Date.now();
const payload = (key = 'stable-recording', count = 1500) => ({ idempotency_key: key, title: key, distance_mi: 1,
  route_points: Array.from({ length: count }, (_, i) => ({ lat: 40 + i / 100000, lng: -105, t: now - count * 2000 + i * 2000, accuracy: 5 })) });
function setup(overrides: Partial<UploadApi> = {}) {
  const store = new MemoryStore(), chunks: number[] = [], finishes: any[] = [];
  const api: UploadApi = { begin: async () => 'server-upload', points: async (_, _id, offset) => { chunks.push(offset); },
    finish: async (_, p) => { finishes.push(p); return { id: 'saved-' + p.idempotency_key }; }, ...overrides };
  const outbox = new RideOutbox(store, api); outbox.select('alice');
  return { store, outbox, chunks, finishes };
}
test('multiple ended rides survive controller recreation and sync without giant request bodies', async () => {
  const { store, outbox, chunks, finishes } = setup();
  await outbox.enqueue('alice', payload('one')); await outbox.enqueue('alice', payload('two'));
  const restored = new RideOutbox(store, { begin: async () => 'id', points: async (_, _id, offset) => { chunks.push(offset); }, finish: async (_, p) => { finishes.push(p); return { id: String(p.idempotency_key) }; } });
  restored.select('alice'); await restored.flush();
  assert.deepEqual(chunks, [0, 1000, 0, 1000]); assert.equal(finishes.length, 2);
  assert.ok(finishes.every(p => !('route_points' in p) && p.upload_id === 'id'));
  assert.ok((await store.list('alice')).every(r => r.state === 'synced'));
});
test('partial chunk retries resume at the acknowledged offset', async () => {
  let fail = true; const offsets: number[] = [];
  const { outbox, store } = setup({ points: async (_, _id, offset) => { offsets.push(offset); if (offset === 1000 && fail) { fail = false; throw new Error('Network lost'); } } });
  await outbox.enqueue('alice', payload()); await outbox.flush();
  assert.equal((await store.get('alice', 'stable-recording'))!.offset, 1000);
  await outbox.retry('alice', 'stable-recording'); await outbox.flush();
  assert.deepEqual(offsets, [0, 1000, 1000]);
  assert.equal((await store.get('alice', 'stable-recording'))!.state, 'synced');
});
test('a lost finalize response replays the same key and spends only one server-side credit', async () => {
  let fail = true; const created = new Set(), seen: unknown[] = [];
  const { outbox, store } = setup({ finish: async (_, p) => { seen.push(p.idempotency_key); created.add(p.idempotency_key);
    if (fail) { fail = false; throw new Error('Response lost after commit'); } return { id: 'one-ride' }; } });
  await outbox.enqueue('alice', payload()); await outbox.flush();
  await outbox.retry('alice', 'stable-recording'); await outbox.flush();
  assert.equal(created.size, 1); assert.deepEqual(seen, ['stable-recording', 'stable-recording']);
  assert.deepEqual((await store.get('alice', 'stable-recording'))!.payload, {});
});
test('allowance failures retain GPS and require explicit retry rather than bypassing credits', async () => {
  const { outbox, store } = setup({ finish: async () => { throw Object.assign(new Error('Allowance exceeded'), { status: 409 }); } });
  await outbox.enqueue('alice', payload()); await outbox.flush();
  const row = (await store.get('alice', 'stable-recording'))!;
  assert.equal(row.state, 'failed'); assert.equal((row.payload.route_points as unknown[]).length, 1500);
});
test('changing accounts stops an old upload before it can upload GPS or finish', async () => {
  let release!: (id: string) => void; let sent = 0;
  const { outbox, store } = setup({ begin: () => new Promise(resolve => { release = resolve; }), points: async () => { sent++; }, finish: async () => { sent++; return { id: 'bad' }; } });
  await outbox.enqueue('alice', payload()); const running = outbox.flush();
  while (!release) await new Promise(resolve => setTimeout(resolve, 0));
  outbox.select('bob'); release('alice-only-upload'); await running;
  assert.equal(sent, 0); assert.equal((await store.list('bob')).length, 0);
});
test('storage failure never acknowledges a local save', async () => {
  const { outbox, store } = setup(); store.fail = true;
  await assert.rejects(() => outbox.enqueue('alice', payload()), /Disk full/);
  assert.equal((await store.list('alice')).length, 0);
});
test('old queued GPS expires without a network upload', async () => {
  let called = false; const { outbox, store } = setup({ begin: async () => { called = true; return 'bad'; } });
  await outbox.enqueue('alice', { ...payload(), route_points: [{ lat: 40, lng: -105, t: now - 91 * 86400_000 }] }); await outbox.flush();
  assert.equal(called, false); assert.equal((await store.list('alice'))[0]!.state, 'expired');
});
