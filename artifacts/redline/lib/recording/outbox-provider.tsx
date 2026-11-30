import { useAuth } from '@clerk/expo';
import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { actOnRideSocial, createRedlineEntity, getGetPersonalStatsQueryKey, getGetRedlineDataQueryKey, getGetRideSocialQueryKey, getGetRideUsageQueryKey } from '@workspace/api-client-react';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { RideOutbox, type Upload, type UploadApi } from './outbox-model';
import { uploadStore } from './outbox-store';
type OutboxValue = { rows: Upload[]; online: boolean; ready: boolean; error: string | null;
  enqueue(payload: Record<string, unknown>): Promise<string>; flush(): Promise<void>; retry(key: string): Promise<void> };
const Context = createContext<OutboxValue | null>(null);
const purgers = new Set<{ owner: string | null; stop: () => void }>();
export async function purgeOutbox(owner: string) { purgers.forEach(item => { if (item.owner === owner) item.stop(); }); await uploadStore.clearOwner(owner); }
function SessionOutbox({ owner, children }: { owner: string | null; children: React.ReactNode }) {
  const auth = useAuth();
  const qc = useQueryClient();
  const [rows, setRows] = useState<Upload[]>([]);
  const [online, setOnline] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef({ uid: auth.userId, getToken: auth.getToken, closed: false, online: true, active: AppState.currentState === 'active' });
  current.current.uid = auth.userId; current.current.getToken = auth.getToken;
  const aborts = useRef(new Set<AbortController>());
  const wake = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sync = useRef<() => Promise<void>>(async () => {});
  const refresh = async () => {
    if (!owner || current.current.closed) return;
    const next = await uploadStore.list(owner);
    if (!current.current.closed && current.current.uid === owner) { setRows(next); setReady(true); }
  };
  const refreshRef = useRef(refresh); refreshRef.current = refresh;
  const [service] = useState(() => {
    const request = async <T,>(who: string, fn: (options: RequestInit) => Promise<T>) => {
      const allowed = () => !current.current.closed && current.current.uid === who;
      if (!allowed()) throw new Error('Account changed. This ride stays with its original rider.');
      const token = await current.current.getToken();
      if (!allowed()) throw new Error('Account changed.');
      if (!token) throw Object.assign(new Error('Sign in again to sync this ride.'), { status: 401 });
      const controller = new AbortController(); aborts.current.add(controller);
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        // Explicit old-owner token + no ambient cookies prevents cross-account uploads on web too.
        return await fn({ credentials: 'omit', signal: controller.signal, headers: { authorization: 'Bearer ' + token } });
      } finally { clearTimeout(timer); aborts.current.delete(controller); }
    };
    const api: UploadApi = {
      begin: (who, key, count, ended) => request(who, async options => {
        const r = await actOnRideSocial({ kind: 'upload.begin', recording_key: key, point_count: count, ended_at: ended }, options);
        if (!r.id) throw new Error('The server could not begin this upload.');
        return r.id;
      }),
      points: (who, id, offset, points) => request(who, async options => {
        await actOnRideSocial({ kind: 'upload.points', target_id: id, offset, points }, options);
      }),
      finish: (who, payload) => request(who, async options => {
        const r = await createRedlineEntity('Ride', payload, options);
        return { id: 'id' in r && typeof r.id === 'string' ? r.id : undefined, discarded: r.discarded === true };
      }),
    };
    const value = new RideOutbox(uploadStore, api, () => { void refreshRef.current().catch(() => setError('Saved ride status could not load. Please reopen Record.')); });
    value.select(owner); return value;
  });
  const flush = async () => {
    if (current.current.closed || !owner || !current.current.online || !current.current.active) return;
    if (wake.current) { clearTimeout(wake.current); wake.current = null; }
    try {
      await service.flush(); await refreshRef.current();
      await Promise.all([qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetPersonalStatsQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetRideSocialQueryKey() }), qc.invalidateQueries({ queryKey: getGetRideUsageQueryKey() })]);
      setError(null);
      const next = (await uploadStore.list(owner)).filter(r => r.state === 'pending');
      if (next.length && !current.current.closed && current.current.active && current.current.online) {
        const due = Math.min(...next.map(r => r.retryAt));
        wake.current = setTimeout(() => { void sync.current(); }, Math.max(1000, due - Date.now()));
      }
    } catch { if (!current.current.closed) setError('Sync paused. Your locally queued rides are kept. Retry when connected.'); }
  };
  sync.current = flush;
  useEffect(() => {
    current.current.closed = false;
    const stop = () => { service.select(null); aborts.current.forEach(c => c.abort()); };
    const purger = { owner, stop }; purgers.add(purger);
    void refreshRef.current().catch(() => setError('Could not load locally queued rides.'));
    const unsubscribe = NetInfo.addEventListener(state => {
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      current.current.online = connected; setOnline(connected);
      if (connected) void sync.current();
      else { if (wake.current) clearTimeout(wake.current); aborts.current.forEach(c => c.abort()); }
    });
    const sub = AppState.addEventListener('change', state => {
      current.current.active = state === 'active';
      if (state === 'active') void sync.current();
      else if (wake.current) { clearTimeout(wake.current); wake.current = null; }
    });
    return () => {
      current.current.closed = true; stop(); purgers.delete(purger);
      unsubscribe(); sub.remove(); if (wake.current) clearTimeout(wake.current);
    };
  }, [service]);
  const value: OutboxValue = { rows: owner && auth.userId === owner ? rows : [], online, ready: !owner || ready, error,
    enqueue: async payload => { if (!owner) throw new Error('Sign in before saving.'); const key = await service.enqueue(owner, payload); await refresh(); return key; },
    flush, retry: async key => { if (owner) { await service.retry(owner, key); await flush(); } } };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function OutboxProvider({ children }: { children: React.ReactNode }) {
  const { userId } = useAuth();
  return <SessionOutbox key={userId ?? 'guest'} owner={userId ?? null}>{children}</SessionOutbox>;
}
export function useRideOutbox() {
  const value = useContext(Context); if (!value) throw new Error('OutboxProvider is required.');
  return value;
}
