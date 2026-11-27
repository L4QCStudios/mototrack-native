import { useAuth } from '@clerk/expo';
import NetInfo from '@react-native-community/netinfo';
import { getDeviceDeletionStatus } from '@workspace/api-client-react';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Spinner } from '@workspace/mototrack-ui/components/native/loading';
import { s, space } from '@workspace/mototrack-ui/components/native/theme';
import { useRedline } from '@/lib/data';
import { purgeLocalRideData } from '@/lib/ride-data';
import { cleanupProofs, rememberCleanupProof } from '@/lib/device-cleanup';
/** Normal session expiration never erases a ride. Only the authenticated tombstone code does. */
export function RevokedAccountGuard({ children }: { children: React.ReactNode }) {
  const { userId, signOut } = useAuth(), st = useRedline();
  const deleted = (st.error as { data?: { code?: string } } | null)?.data?.code === 'ACCOUNT_DELETED';
  const [error, setError] = useState<string | null>(null), running = useRef(false);
  const auth = useRef({ userId, signOut }); auth.current = { userId, signOut };
  useEffect(() => {
    if (userId && st.cleanupProof) void rememberCleanupProof(userId, st.cleanupProof).catch(() => setError('Device cleanup registration failed. Reopen the app to retry.'));
  }, [userId, st.cleanupProof]);
  useEffect(() => {
    let checking = false, closed = false;
    let request: AbortController | null = null;
    const check = async () => {
      if (checking || closed || AppState.currentState !== 'active') return;
      checking = true;
      try {
        for (const item of await cleanupProofs()) {
          if (closed) break;
          request = new AbortController();
          const timer = setTimeout(() => request?.abort(), 10000);
          let status;
          try { status = await getDeviceDeletionStatus({ proof: item.proof }, { credentials: 'omit', headers: { authorization: '' }, signal: request.signal }); }
          finally { clearTimeout(timer); request = null; }
          if (closed) break;
          if (status.deleted) {
            await purgeLocalRideData(item.owner);
            if (auth.current.userId === item.owner) await auth.current.signOut();
          }
        }
      } catch { /* Network/storage denial keeps data intact; retry on next foreground/connect event. */ }
      finally { checking = false; }
    };
    const connection = NetInfo.addEventListener(state => { if (state.isConnected && state.isInternetReachable !== false) void check(); });
    const app = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    void check();
    return () => { closed = true; request?.abort(); connection(); app.remove(); };
  }, []);
  const cleanup = async () => {
    if (!userId || running.current) return;
    running.current = true; setError(null);
    try { await purgeLocalRideData(userId); await signOut(); }
    catch { setError('Your account was deleted, but this device could not erase its local rides. Retry device cleanup.'); }
    finally { running.current = false; }
  };
  useEffect(() => { if (deleted && userId) void cleanup(); }, [deleted, userId]);
  if (!deleted) return <View style={{ flex: 1 }}>
    {error ? <View style={{ padding: space['4'], gap: space['3'] }}><Message text={error} /><Button label="Retry device registration" variant="outline" onPress={async () => {
      if (!userId || !st.cleanupProof) return;
      try { await rememberCleanupProof(userId, st.cleanupProof); setError(null); }
      catch { setError('Device cleanup registration failed. Free device storage and retry.'); }
    }} /></View> : null}
    {children}
  </View>;
  return <View style={[s.screen, { padding: space['6'], gap: space['4'], justifyContent: 'center' }]}>
    <Text style={s.body}>This account was deleted. Removing its local ride data from this device.</Text>
    {error ? <><Message text={error} /><Button label="Retry device cleanup" onPress={cleanup} /></> : <Spinner label="Erasing local ride data" />}
  </View>;
}
