import { recordingDatabase } from './repository.native';
import type { StoredUpload, Upload, UploadStore } from './outbox-model';
let initialized = false;
function db() {
  const d = recordingDatabase();
  if (!initialized) {
    d.execSync(`CREATE TABLE IF NOT EXISTS ride_outbox (
      owner TEXT NOT NULL, key TEXT NOT NULL, meta TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(owner,key));`);
    initialized = true;
  }
  return d;
}
const meta = ({ payload: _payload, ...value }: StoredUpload) => value;
export const uploadStore: UploadStore = {
  async list(owner) { return db().getAllSync<{ meta: string }>('SELECT meta FROM ride_outbox WHERE owner=?', owner).map(r => JSON.parse(r.meta) as Upload).sort((a, b) => a.createdAt - b.createdAt); },
  async get(owner, key) { const row = db().getFirstSync<{ meta: string; payload: string }>('SELECT meta,payload FROM ride_outbox WHERE owner=? AND key=?', owner, key); return row ? { ...JSON.parse(row.meta), payload: JSON.parse(row.payload) } : null; },
  async put(row) { db().withTransactionSync(() => db().runSync('INSERT OR IGNORE INTO ride_outbox(owner,key,meta,payload) VALUES(?,?,?,?)', row.owner, row.key, JSON.stringify(meta(row)), JSON.stringify(row.payload))); },
  async patch(owner, key, patch) {
    db().withTransactionSync(() => {
      const row = db().getFirstSync<{ meta: string }>('SELECT meta FROM ride_outbox WHERE owner=? AND key=?', owner, key);
      if (row) {
        db().runSync('UPDATE ride_outbox SET meta=? WHERE owner=? AND key=?', JSON.stringify({ ...JSON.parse(row.meta), ...patch }), owner, key);
        if (patch.state === 'synced') db().runSync("UPDATE ride_outbox SET payload='{}' WHERE owner=? AND key=?", owner, key);
      }
    });
  },
  async forget(owner, key) { db().runSync('DELETE FROM ride_outbox WHERE owner=? AND key=?', owner, key); },
  async clearOwner(owner) { db().runSync('DELETE FROM ride_outbox WHERE owner=?', owner); },
  async expire(owner, before) {
    for (const row of await uploadStore.list(owner)) if (row.endedAt < before && row.state !== 'synced' && row.state !== 'expired') {
      await uploadStore.patch(owner, row.key, { state: 'expired', error: 'The 90-day GPS retention window passed. GPS was erased; this ride summary stays here.' });
      db().runSync("UPDATE ride_outbox SET payload='{}' WHERE owner=? AND key=?", owner, row.key);
    }
  },
};
