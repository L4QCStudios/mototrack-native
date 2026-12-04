import AsyncStorage from '@react-native-async-storage/async-storage';
const KEY = 'redline:device-cleanup:v1';
type Proof = { owner: string; proof: string };
let tail: Promise<unknown> = Promise.resolve();
function edit(fn: (proofs: Proof[]) => Proof[]) {
  const next = tail.then(async () => { const rows = JSON.parse(await AsyncStorage.getItem(KEY) ?? '[]') as Proof[];
    await AsyncStorage.setItem(KEY, JSON.stringify(fn(rows))); });
  tail = next.catch(() => {}); return next;
}
export const rememberCleanupProof = (owner: string, proof: string) => edit(rows => [...rows.filter(r => r.owner !== owner), { owner, proof }]);
export const forgetCleanupProof = (owner: string) => edit(rows => rows.filter(r => r.owner !== owner));
export async function cleanupProofs(): Promise<Proof[]> { await tail; return JSON.parse(await AsyncStorage.getItem(KEY) ?? '[]'); }
