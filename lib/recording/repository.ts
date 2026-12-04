import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GeoPt } from '../types';
import type { Draft, RecordingRepository } from './model';

const key = (owner: string) => 'redline:recording:v1:' + encodeURIComponent(owner);
const active = 'redline:recording:active:v1';
// Browser/Expo web fallback only; native uses an append-only SQLite point journal.
export const repository: RecordingRepository = {
  async activeOwner() { return AsyncStorage.getItem(active); },
  async activate(owner) { if (owner) await AsyncStorage.setItem(active, owner); else await AsyncStorage.removeItem(active); },
  async read(owner) {
    const raw = await AsyncStorage.getItem(key(owner));
    return raw ? (JSON.parse(raw) as { draft: Draft }).draft : null;
  },
  async points(owner, id, after = 0) {
    const raw = await AsyncStorage.getItem(key(owner));
    const row = raw ? JSON.parse(raw) as { draft: Draft; points: GeoPt[] } : null;
    return row?.draft.id === id ? row.points.slice(after) : [];
  },
  async write(draft, append, expectedRevision) {
    const raw = await AsyncStorage.getItem(key(draft.owner));
    const row = raw ? JSON.parse(raw) as { draft: Draft; points: GeoPt[] } : null;
    if ((row?.draft.revision ?? null) !== expectedRevision) throw new Error('The recording changed in another session. Reopen Record to recover it.');
    await AsyncStorage.setItem(key(draft.owner), JSON.stringify({ draft, points: [...(row?.points ?? []), ...append] }));
  },
  async remove(owner, id) {
    if ((await repository.read(owner))?.id === id) await AsyncStorage.removeItem(key(owner));
  },
};
