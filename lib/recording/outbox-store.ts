import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StoredUpload, Upload, UploadStore } from './outbox-model';
const prefix = (owner: string) => 'redline:outbox:v1:' + encodeURIComponent(owner);
const dataKey = (owner: string, key: string) => prefix(owner) + ':gps:' + encodeURIComponent(key);
let tail: Promise<unknown> = Promise.resolve();
function write<T>(fn: () => Promise<T>) { const next = tail.then(fn); tail = next.catch(() => {}); return next; }
async function list(owner: string): Promise<Upload[]> { return JSON.parse(await AsyncStorage.getItem(prefix(owner)) ?? '[]'); }
export const uploadStore: UploadStore = {
  async list(owner) { await tail; return list(owner); },
  async get(owner, key) {
    await tail;
    const row = (await list(owner)).find(r => r.key === key);
    const payload = await AsyncStorage.getItem(dataKey(owner, key));
    return row ? { ...row, payload: JSON.parse(payload ?? '{}') } : null;
  },
  put: row => write(async () => {
    const rows = await list(row.owner);
    if (rows.some(r => r.key === row.key)) return;
    const { payload, ...metadata } = row;
    // Payload before index: a quota/storage failure can never acknowledge a missing GPS journal.
    await AsyncStorage.setItem(dataKey(row.owner, row.key), JSON.stringify(payload));
    await AsyncStorage.setItem(prefix(row.owner), JSON.stringify([...rows, metadata]));
  }),
  patch: (owner, key, patch) => write(async () => {
    const rows = await list(owner);
    await AsyncStorage.setItem(prefix(owner), JSON.stringify(rows.map(r => r.key === key ? { ...r, ...patch } : r)));
    if (patch.state === 'synced') await AsyncStorage.removeItem(dataKey(owner, key));
  }),
  forget: (owner, key) => write(async () => {
    await AsyncStorage.setItem(prefix(owner), JSON.stringify((await list(owner)).filter(r => r.key !== key)));
    await AsyncStorage.removeItem(dataKey(owner, key));
  }),
  clearOwner: owner => write(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter(k => k === prefix(owner) || k.startsWith(prefix(owner) + ':'));
    await AsyncStorage.multiRemove(keys);
  }),
  expire: (owner, before) => write(async () => {
    const rows = await list(owner);
    for (const row of rows) if (row.endedAt < before && !['synced', 'expired'].includes(row.state)) {
      row.state = 'expired'; row.error = 'The 90-day GPS retention window passed. GPS was erased; this ride summary stays here.';
      await AsyncStorage.removeItem(dataKey(owner, row.key));
    }
    await AsyncStorage.setItem(prefix(owner), JSON.stringify(rows));
  }),
};
