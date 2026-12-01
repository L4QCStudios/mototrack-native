import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import { AppState, Platform } from 'react-native';
import { deviceTimezone } from './device-timezone';
import { getLocales } from 'expo-localization';
import NetInfo from '@react-native-community/netinfo';
import {
  getRideReminders, updateRideReminders, registerRideReminderInstallation, updateRideReminderPresence,
  type RideReminderSettings,
} from '@workspace/api-client-react';
import { useRecording } from '@/lib/recording/provider';
import { withInstallation, detachInstallation, persistInstallation } from './installation';
import { listenForReminder, notificationAccess, notificationChannel, pushToken } from './platform';
import type { NotificationAccess } from './notification-policy';

type Reminders = {
  settings: RideReminderSettings | null; busy: boolean; error: string | null;
  delivery: NotificationAccess | 'checking' | 'error' | 'off';
  garageDelivery: NotificationAccess | 'checking' | 'error' | 'off';
  eventDelivery: NotificationAccess | 'checking' | 'error' | 'off';
  toggle: () => Promise<void>; toggleGarage: () => Promise<void>; toggleEvents: () => Promise<void>; allowNotifications: () => Promise<void>; refresh: () => Promise<void>; detach: () => Promise<void>;
};
const Context = createContext<Reminders | null>(null);
let pendingReminder: { owner: string; route: '/record' | '/garage' } | null = null;
let pendingSocial: { owner: string; data: Record<string, unknown> } | null = null;
function openSocial(data: Record<string, unknown>) {
  const route = typeof data.route === 'string' ? data.route : '';
  const match = route.match(/^\/(groups|riders|events|rides)\/([A-Za-z0-9_-]{1,128})$/);
  if (!match) return;
  if (data.kind === 'group' && match[1] === 'groups') router.push({ pathname: '/groups/[groupId]', params: { groupId: match[2]! } });
  if (data.kind === 'follow' && match[1] === 'riders') router.push({ pathname: '/riders/[riderId]', params: { riderId: match[2]! } });
  if (data.kind === 'event-reminder' && match[1] === 'events') router.push({ pathname: '/events/[eventId]', params: { eventId: match[2]! } });
  if ((data.kind === 'ride_cheer' || data.kind === 'ride_comment') && match[1] === 'rides') router.push({ pathname: '/rides/[rideId]', params: { rideId: match[2]! } });
}
function SessionReminders({ owner, children }: { owner: string | null; children: React.ReactNode }) {
  const recording = useRecording();
  const [settings, setSettings] = useState<RideReminderSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [delivery, setDelivery] = useState<Reminders['delivery']>('checking');
  const current = useRef({ owner, enabled: false, garageEnabled: false, eventEnabled: false, phase: 'idle', closed: false, epoch: 0, active: AppState.currentState === 'active' });
  const revision = useRef(0);
  const latch = useRef(false);
  current.current.owner = owner;
  current.current.enabled = !!settings?.enabled;
  current.current.garageEnabled = !!settings?.garage_enabled;
  current.current.eventEnabled = !!settings?.event_enabled;
  current.current.phase = recording.status === 'recording' || recording.status === 'paused' ? recording.status : 'idle';
  useEffect(() => {
    current.current.closed = false;
    current.current.epoch++;
    if (!owner) void withInstallation(detachInstallation).catch(() => {});
    return () => {
      current.current.closed = true;
      current.current.epoch++;
      // Proof-based cleanup remains independent of a live Clerk session.
      void withInstallation(async installation => {
        if (installation.owner === owner) await detachInstallation(installation);
      }).catch(() => {});
    };
  }, []);
  const request = () => ({ headers: { 'X-Reminder-Account': owner ?? '' }, signal: AbortSignal.timeout(10000) });
  const sync = async (ask: boolean) => {
    if (!owner || current.current.closed || !current.current.active || !recording.ready) return;
    const epoch = current.current.epoch;
    const alive = () => !current.current.closed && current.current.epoch === epoch;
    try {
      await withInstallation(async installation => {
        if (!alive()) return;
        if (installation.owner && installation.owner !== owner) await detachInstallation(installation);
        if (!alive()) return;
        // Account consent + existing OS permission suffice on a fresh phone.
        // Retain previously authorized social delivery when ride reminders are off.
        const wanted = current.current.enabled || current.current.garageEnabled || current.current.eventEnabled || installation.pushOwner === owner;
        let access: Reminders['delivery'] = wanted ? await notificationAccess() : 'off';
        let token: string | null = null;
        if (!alive()) return;
        if (wanted && (access === 'ready' || ask && (access === 'permission' || access === 'settings'))) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            token = await Promise.race([
              pushToken(ask),
              new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Notification setup timed out')), 15000); }),
            ]);
          }
          catch (failure) {
            const latest = await notificationAccess();
            if (latest === 'ready') throw failure;
            access = latest;
          } finally { clearTimeout(timer); }
          if (!token) access = await notificationAccess();
        }
        if (!alive()) return;
        if (token) installation.pushOwner = owner;
        installation.owner = owner;
        await persistInstallation(installation);
        if (!alive()) return;
        await registerRideReminderInstallation({ ...installation, platform: Platform.OS as 'ios' | 'android' | 'web', token,
          notification_channel: token ? notificationChannel : null, timezone: deviceTimezone(),
          locale: getLocales()[0]?.languageTag ?? 'en-US' }, request());
        if (!alive()) return;
        await updateRideReminderPresence({ ...installation, phase: current.current.phase as 'idle' | 'recording' | 'paused' }, request());
        if (alive()) setDelivery(token ? 'ready' : access === 'ready' ? 'error' : access);
      });
    } catch {
      if (alive()) setDelivery('error');
    }
  };
  const refresh = async () => {
    if (!owner || current.current.closed || !current.current.active || latch.current) return;
    const epoch = current.current.epoch;
    const version = ++revision.current;
    const alive = () => !current.current.closed && current.current.epoch === epoch && version === revision.current;
    setRefreshing(true);
    try {
      const value = await getRideReminders(request());
      if (!alive()) return;
      current.current.enabled = value.enabled;
      current.current.garageEnabled = value.garage_enabled;
      current.current.eventEnabled = value.event_enabled;
      setSettings(value); setError(null);
      await sync(false);
    } catch (failure) {
      if (alive()) setError(failure instanceof Error ? failure.message : 'Could not refresh ride reminders.');
    } finally { if (alive()) setRefreshing(false); }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    void refresh();
    const listener = AppState.addEventListener('change', state => {
      current.current.active = state === 'active';
      if (state === 'active') void refresh();
    });
    let connected: boolean | null = null;
    const unsubscribe = NetInfo.addEventListener(state => {
      const next = state.isConnected !== false && state.isInternetReachable !== false;
      if (next && connected === false) void refresh();
      connected = next;
    });
    return () => { listener.remove(); unsubscribe(); };
  }, [owner, recording.ready]);
  useEffect(() => {
    if (!owner || !recording.ready) return;
    void sync(false);
  }, [owner, recording.status, recording.ready]);
  useEffect(() => listenForReminder(
    () => current.current.owner,
    kind => (kind === 'event-reminder' ? current.current.eventEnabled : kind === 'garage-service' ? current.current.garageEnabled : current.current.enabled) && current.current.phase === 'idle',
    data => {
      const destination = data.kind === 'garage-service' ? '/garage' : '/record';
      // Never reveal the previous rider's account when a notification is opened after switching.
      if (!current.current.owner) {
        if (data.kind === 'group' || data.kind === 'follow' || data.kind === 'event-reminder' || data.kind === 'ride_cheer' || data.kind === 'ride_comment') {
          pendingReminder = null;
          pendingSocial = { owner: String(data.owner_id), data }; router.push('/login'); return;
        }
        pendingSocial = null;
        pendingReminder = typeof data.owner_id === 'string' ? { owner: data.owner_id, route: destination } : null;
        router.push('/login'); return;
      }
      if (data.owner_id !== current.current.owner) return;
      if (data.kind === 'group' || data.kind === 'follow' || data.kind === 'event-reminder' || data.kind === 'ride_cheer' || data.kind === 'ride_comment') { openSocial(data); return; }
      router.push(destination);
    },
    () => { void refreshRef.current(); },
  ), []);
  useEffect(() => {
    if (owner && pendingSocial) {
      const pending = pendingSocial; pendingSocial = null;
      if (owner === pending.owner) openSocial(pending.data);
    }
    if (!owner || !pendingReminder) return;
    const pending = pendingReminder;
    pendingReminder = null;
    if (owner === pending.owner) router.replace(pending.route);
  }, [owner]);
  const action = async (fn: () => Promise<void>) => {
    if (latch.current || current.current.closed) return;
    latch.current = true;
    const epoch = current.current.epoch;
    revision.current++;
    setRefreshing(false);
    setBusy(true); setError(null);
    try { await fn(); } catch {
      if (!current.current.closed && current.current.epoch === epoch)
        setError('Could not confirm your reminder preference. Refresh settings and retry.');
    } finally {
      latch.current = false;
      if (!current.current.closed && current.current.epoch === epoch) setBusy(false);
    }
  };
  const detach = async () => {
    const epoch = ++current.current.epoch;
    current.current.closed = true;
    try {
      await withInstallation(detachInstallation);
      if (current.current.epoch === epoch) setDelivery('off');
    }
    finally { if (current.current.epoch === epoch) current.current.closed = false; }
  };
  const togglePreference = (field: 'enabled' | 'garage_enabled' | 'event_enabled') => action(async () => {
      if (!settings || !owner) return;
      const epoch = current.current.epoch;
      const value = await updateRideReminders({ [field]: !settings[field] }, request());
      if (current.current.closed || current.current.epoch !== epoch) return;
      current.current.enabled = value.enabled;
      current.current.garageEnabled = value.garage_enabled;
      current.current.eventEnabled = value.event_enabled;
      setSettings(value);
      // Notification availability must never roll back a saved account choice.
      if (value.enabled || value.garage_enabled || value.event_enabled) setDelivery('checking');
      void sync(false);
    });
  return <Context.Provider value={{ settings, busy: busy || refreshing && !settings, error, delivery: settings?.enabled ? delivery : 'off',
    garageDelivery: settings?.garage_enabled ? delivery : 'off', eventDelivery: settings?.event_enabled ? delivery : 'off', refresh, detach,
    toggle: () => togglePreference('enabled'), toggleGarage: () => togglePreference('garage_enabled'), toggleEvents: () => togglePreference('event_enabled'),
    allowNotifications: () => action(async () => { if (current.current.enabled || current.current.garageEnabled || current.current.eventEnabled) await sync(true); }),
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
