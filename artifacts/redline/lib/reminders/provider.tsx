import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import { AppState, Platform } from 'react-native';
import {
  getRideReminders, updateRideReminders, registerRideReminderInstallation, updateRideReminderPresence,
  type RideReminderSettings,
} from '@workspace/api-client-react';
import { useRecording } from '@/lib/recording/provider';
import { withInstallation, detachInstallation, persistInstallation } from './installation';
import { listenForReminder, nativePushAvailable, notificationChannel, pushToken } from './platform';

type Reminders = {
  settings: RideReminderSettings | null; busy: boolean; error: string | null; deviceConnected: boolean;
  toggle: () => Promise<void>; connect: () => Promise<void>; refresh: () => Promise<void>; detach: () => Promise<void>;
};
const Context = createContext<Reminders | null>(null);
let pendingRecordOwner: string | null = null;
let pendingSocial: { owner: string; data: Record<string, unknown> } | null = null;
function openSocial(data: Record<string, unknown>) {
  const route = typeof data.route === 'string' ? data.route : '';
  const match = route.match(/^\/(groups|riders)\/([A-Za-z0-9_-]{1,128})$/);
  if (!match) return;
  if (data.kind === 'group' && match[1] === 'groups') router.push({ pathname: '/groups/[groupId]', params: { groupId: match[2]! } });
  if (data.kind === 'follow' && match[1] === 'riders') router.push({ pathname: '/riders/[riderId]', params: { riderId: match[2]! } });
}
function SessionReminders({ owner, children }: { owner: string | null; children: React.ReactNode }) {
  const recording = useRecording();
  const [settings, setSettings] = useState<RideReminderSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deviceConnected, setConnected] = useState(false);
  const current = useRef({ owner, enabled: false, phase: 'idle', closed: false });
  current.current.owner = owner;
  current.current.enabled = !!settings?.enabled;
  current.current.phase = recording.status === 'recording' || recording.status === 'paused' ? recording.status : 'idle';
  const request = () => ({ headers: { 'X-Reminder-Account': owner ?? '' }, signal: AbortSignal.timeout(10000) });
  const sync = async (ask: boolean) => {
    if (!owner || current.current.closed || !recording.ready) return;
    // Read permission only on foreground; prompt only from an explicit button press.
    await withInstallation(async installation => {
      if (current.current.closed) return;
      if (installation.owner && installation.owner !== owner) await detachInstallation(installation);
      const token = ask || installation.pushOwner === owner ? await pushToken(ask) : null;
      if (current.current.closed) return;
      if (ask && token) installation.pushOwner = owner;
      installation.owner = owner;
      await persistInstallation(installation);
      await registerRideReminderInstallation({ ...installation, platform: Platform.OS as 'ios' | 'android' | 'web', token,
        notification_channel: token ? notificationChannel : null }, request());
      await updateRideReminderPresence({ ...installation, phase: current.current.phase as 'idle' | 'recording' | 'paused' }, request());
      if (!current.current.closed) setConnected(!!token);
    });
  };
  const refresh = async () => {
    if (!owner) return;
    try {
      const value = await getRideReminders(request());
      if (!current.current.closed) { setSettings(value); setError(null); }
      await sync(false);
    } catch (failure) {
      if (!current.current.closed) setError(failure instanceof Error ? failure.message : 'Could not refresh ride reminders.');
    }
  };
  useEffect(() => {
    if (recording.ready) void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => listener.remove();
  }, [owner, recording.ready]);
  useEffect(() => {
    if (!owner || !recording.ready) return;
    void sync(false).catch(() => setError('Recording status could not sync. Reminders may not reflect offline activity yet.'));
  }, [owner, recording.status, recording.ready]);
  useEffect(() => {
    current.current.closed = false;
    if (!owner) void withInstallation(detachInstallation).catch(() => {});
    return () => {
      current.current.closed = true;
      // Revocation-only proof also works when the old Clerk session has expired.
      void withInstallation(async installation => {
        if (installation.owner === owner) await detachInstallation(installation);
      }).catch(() => {});
    };
  }, []);
  useEffect(() => listenForReminder(
    () => current.current.owner,
    () => current.current.enabled && current.current.phase === 'idle',
    data => {
      // Never reveal the previous rider's account when a notification is opened after switching.
      if (!current.current.owner) {
        if (data.kind === 'group' || data.kind === 'follow') {
          pendingRecordOwner = null;
          pendingSocial = { owner: String(data.owner_id), data }; router.push('/login'); return;
        }
        pendingSocial = null;
        pendingRecordOwner = typeof data.owner_id === 'string' ? data.owner_id : null;
        router.push('/login'); return;
      }
      if (data.owner_id !== current.current.owner) return;
      if (data.kind === 'group' || data.kind === 'follow') { openSocial(data); return; }
      router.push('/record');
    },
    () => { void refresh(); },
  ), []);
  useEffect(() => {
    if (owner && pendingSocial) {
      const pending = pendingSocial; pendingSocial = null;
      if (owner === pending.owner) openSocial(pending.data);
    }
    if (!owner || !pendingRecordOwner) return;
    const sameOwner = owner === pendingRecordOwner;
    pendingRecordOwner = null;
    if (sameOwner) router.replace('/record');
  }, [owner]);
  const action = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update reminders.'); }
    finally { setBusy(false); }
  };
  const detach = async () => {
    current.current.closed = true;
    try { await withInstallation(detachInstallation); setConnected(false); }
    finally { current.current.closed = false; }
  };
  return <Context.Provider value={{ settings, busy, error, deviceConnected, refresh, detach,
    toggle: () => action(async () => {
      if (!settings || !owner) return;
      if (!settings.enabled && Platform.OS !== 'web') {
        // Explicitly explain unsupported builds rather than silently pretending to register.
        if (!nativePushAvailable) await pushToken(true);
        await sync(true);
      }
      setSettings(await updateRideReminders({ enabled: !settings.enabled }, request()));
    }),
    connect: () => action(async () => { await sync(true); if (owner) setSettings(await getRideReminders(request())); }),
  }}>{children}</Context.Provider>;
}
export function RideRemindersProvider({ children }: { children: React.ReactNode }) {
  const { userId } = useAuth();
  return <SessionReminders key={userId ?? 'signed-out'} owner={userId ?? null}>{children}</SessionReminders>;
}
export function useRideReminders() {
  const context = useContext(Context);
  if (!context) throw new Error('RideRemindersProvider is required.');
  return context;
}
