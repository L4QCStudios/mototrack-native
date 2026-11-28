import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetRideUsageQueryKey, getGetGarageQueryKey, getGetRedlineDataQueryKey, getListRedlineEntitiesQueryKey,
  useCheckRideEligibility, useGetRideUsage, type RideUsage,
} from '@workspace/api-client-react';
import { router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useRecording } from './recording/provider';
import { allowancePollInterval } from './power-policy';

export type RecPhase = 'idle' | 'live' | 'finished';
export type StartResult = 'ok' | 'blocked' | 'error';

type Ctx = {
  usage: RideUsage | null;
  usageLoading: boolean;
  usageError: unknown;
  refetchUsage: () => Promise<RideUsage | null>;
  setUsage: (u: RideUsage) => void;
  isPro: boolean;
  /** Ads only for confirmed free, signed-in riders who are not mid-ride. */
  showAds: boolean;
  recPhase: RecPhase;
  checkStart: () => Promise<StartResult>;
  checking: boolean;
  /** Shows the placeholder interstitial at most once per app session, free riders only. */
  maybeInterstitial: () => Promise<void>;
  interstitialOpen: boolean;
  closeInterstitial: () => void;
  notice: string | null;
  setNotice: (n: string | null) => void;
};

const UsageCtx = createContext<Ctx | null>(null);
let interstitialShownThisSession = false;

const proActive = (u: RideUsage | null, skewMs: number) =>
  !!u && u.is_pro && !!u.pro_expires_at && Date.parse(u.pro_expires_at) > Date.now() + skewMs;

export function UsageProvider({ children }: { children: React.ReactNode }) {
  const { isLoaded, userId } = useAuth();
  const recording = useRecording();
  const qc = useQueryClient();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const enabled = isLoaded && !!userId;
  const q = useGetRideUsage({ query: {
    queryKey: getGetRideUsageQueryKey(), enabled, staleTime: 5000,
    refetchInterval: allowancePollInterval(enabled, active, recording.status), refetchIntervalInBackground: false, refetchOnWindowFocus: true,
  } });
  const raw = q.data ?? null;
  // Identity-safe: never show another account's numbers.
  const usage = enabled && raw && raw.user_id === userId && !q.isError ? raw : null;
  // Server clock offset: positive means server ahead of device.
  const skew = usage ? Date.parse(usage.server_time) - q.dataUpdatedAt : 0;

  const refetchRef = useRef(q.refetch);
  refetchRef.current = q.refetch;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s: AppStateStatus) => {
      setActive(s === 'active');
    });
    return () => sub.remove();
  }, []);

  // Refresh exactly at month rollover or Pro expiry, measured on the server clock.
  useEffect(() => {
    if (!usage) return;
    const serverNow = Date.now() + skew;
    const edges = [Date.parse(usage.next_reset_at), usage.pro_expires_at ? Date.parse(usage.pro_expires_at) : NaN]
      .filter((x) => Number.isFinite(x) && x > serverNow);
    if (!edges.length) return;
    const wait = Math.min(Math.min(...edges) - serverNow + 750, 2147483000);
    const id = setTimeout(() => { void refetchRef.current(); }, wait);
    return () => clearTimeout(id);
  }, [usage, skew]);

  const recPhase: RecPhase = recording.status === 'recording' || recording.status === 'paused' ? 'live' : recording.status === 'finished' ? 'finished' : 'idle';
  const [notice, setNotice] = useState<string | null>(null);
  const [interstitialOpen, setInterstitialOpen] = useState(false);

  const setUsage = useCallback((u: RideUsage) => { qc.setQueryData(getGetRideUsageQueryKey(), u); }, [qc]);
  const refetchUsage = useCallback(async () => {
    if (!enabled) return null;
    const r = await refetchRef.current();
    return r.isError ? null : r.data ?? null;
  }, [enabled]);

  const check = useCheckRideEligibility();
  const checkFn = useRef(check.mutateAsync);
  checkFn.current = check.mutateAsync;
  const latch = useRef(false);
  const [checking, setChecking] = useState(false);
  const checkStart = useCallback(async (): Promise<StartResult> => {
    if (latch.current) return 'error';
    latch.current = true; setChecking(true);
    try {
      const u = await checkFn.current();
      if (!u || u.user_id !== userId) return 'error';
      setUsage(u);
      return u.can_start ? 'ok' : 'blocked';
    } catch { return 'error'; } finally { latch.current = false; setChecking(false); }
  }, [setUsage, userId]);

  const maybeInterstitial = useCallback(async () => {
    if (interstitialShownThisSession) return;
    try {
      const u = await refetchUsage();
      if (!u || u.user_id !== userId || u.is_pro) return;
      if (interstitialShownThisSession) return;
      interstitialShownThisSession = true;
      setInterstitialOpen(true);
    } catch { /* ad check failure never affects a committed save */ }
  }, [refetchUsage, userId]);

  const isPro = proActive(usage, skew);
  const garageEntitlement = useRef<string | null>(null);
  useEffect(() => {
    const key = usage && userId ? `${userId}:${isPro}` : null;
    if (!key) return;
    const previous = garageEntitlement.current;
    garageEntitlement.current = key;
    if (!previous || key === previous) return;
    // Expiry and restoration refresh server-owned bike details on every screen.
    void qc.invalidateQueries({ queryKey: getGetGarageQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() });
    void qc.invalidateQueries({ queryKey: getListRedlineEntitiesQueryKey('Motorcycle') });
  }, [usage, userId, isPro, qc]);
  const showAds = !!usage && !isPro && recPhase !== 'live';
  // Close an open placeholder the moment the rider is Pro, live, signed out or switched.
  useEffect(() => { if (!showAds) setInterstitialOpen(false); }, [showAds, userId]);
  const value = useMemo<Ctx>(() => ({
    usage, usageLoading: enabled && q.isLoading, usageError: q.error, refetchUsage, setUsage, isPro,
    showAds,
    recPhase, checkStart, checking, maybeInterstitial,
    interstitialOpen: interstitialOpen && showAds, closeInterstitial: () => setInterstitialOpen(false), notice, setNotice,
  }), [usage, enabled, q.isLoading, q.error, refetchUsage, setUsage, isPro, showAds, recPhase, checkStart, checking, maybeInterstitial, interstitialOpen, notice]);
  return <UsageCtx.Provider value={value}>{children}</UsageCtx.Provider>;
}

export function useUsage() {
  const c = useContext(UsageCtx);
  if (!c) throw new Error('useUsage must be used inside UsageProvider');
  return c;
}

/** Shared Start-ride entry: checks fresh server eligibility before opening the recorder. */
export function useStartRide() {
  const u = useUsage();
  const { userId } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const start = useCallback(async (params?: { roadId?: string; roadName?: string }) => {
    setError(null);
    if (!userId) { router.push('/login'); return; }
    const go = () => (params ? router.navigate({ pathname: '/record', params }) : router.navigate('/record'));
    if (u.recPhase !== 'idle') { go(); return; }
    const r = await u.checkStart();
    if (r === 'ok') go();
    else if (r === 'blocked') router.push('/upgrade');
    else setError("Couldn't confirm your ride allowance. Check your connection and retry.");
  }, [u, userId]);
  return { start, checking: u.checking, error };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthLabel(month: string) {
  const [y, m] = month.split('-');
  const i = Number(m) - 1;
  return (MONTHS[i] ?? month) + ' ' + (y ?? '') + ' (UTC)';
}

export function rideLimitUsage(e: unknown): RideUsage | null {
  const x = e as { status?: number; data?: { code?: string; usage?: RideUsage } } | null;
  return x?.status === 409 && x.data?.code === 'RIDE_LIMIT_REACHED' ? x.data.usage ?? null : null;
}
