import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { haversineMiles } from '@/lib/geo';
import type { GeoPt } from '@/lib/types';

export type RecStatus = 'idle' | 'recording' | 'paused' | 'finished';
const BLOCKED = 'Location permission is blocked — allow location for this app, then start again.';
const UNAVAILABLE = 'Location is unavailable — check permissions.';

/** Foreground GPS state machine (spec 11.1): idle -> recording <-> paused -> finished -> idle. */
export function useRideRecorder() {
  const [status, setStatus] = useState<RecStatus>('idle');
  const [points, setPoints] = useState<GeoPt[]>([]);
  const [speed, setSpeed] = useState(0);
  const [maxSpeed, setMaxSpeed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sub = useRef<Location.LocationSubscription | null>(null);
  const prev = useRef<GeoPt | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    if (status !== 'recording') return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  const clearWatch = () => {
    generation.current++;
    sub.current?.remove();
    sub.current = null;
  };
  useEffect(() => clearWatch, []);

  const onPosition = useCallback((loc: Location.LocationObject) => {
    const acc = loc.coords.accuracy;
    const point: GeoPt = { lat: loc.coords.latitude, lng: loc.coords.longitude, t: Date.now(), ...(typeof acc === 'number' && Number.isFinite(acc) && acc >= 0 ? { accuracy: acc } : {}) };
    if (prev.current) {
      const delta = haversineMiles(prev.current, point);
      if (delta > 0.002) {
        setDistance((d) => d + delta);
        prev.current = point;
        setPoints((p) => [...p, point]);
      }
    } else {
      prev.current = point;
      setPoints([point]);
    }
    const s = loc.coords.speed != null && loc.coords.speed >= 0 ? loc.coords.speed * 2.23694 : 0;
    setSpeed(s);
    setMaxSpeed((m) => Math.max(m, s));
  }, []);

  const watch = useCallback(async () => {
    clearWatch();
    const current = generation.current;
    try {
      const enabled = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!enabled) throw new Error("This device can't share its location.");
      const perm = await Location.requestForegroundPermissionsAsync();
      if (current !== generation.current) return;
      if (!perm.granted) {
        clearWatch();
        setSpeed(0);
        setStatus('idle');
        setError(BLOCKED);
        return;
      }
      const subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
        position => { if (generation.current === current) onPosition(position); },
      );
      if (generation.current !== current) subscription.remove();
      else sub.current = subscription;
    } catch (e) {
      if (current !== generation.current) return;
      clearWatch();
      setStatus('idle');
      setError((e as Error)?.message || UNAVAILABLE);
    }
  }, [onPosition]);

  const start = useCallback(async () => {
    clearWatch();
    prev.current = null;
    setPoints([]); setSpeed(0); setMaxSpeed(0); setDistance(0); setSeconds(0); setError(null);
    setStatus('recording');
    await watch();
  }, [watch]);
  const pause = useCallback(() => { clearWatch(); setSpeed(0); setStatus('paused'); }, []);
  const resume = useCallback(async () => { setStatus('recording'); await watch(); }, [watch]);
  const stop = useCallback(() => { clearWatch(); setSpeed(0); setStatus('finished'); }, []);
  const reset = useCallback(() => {
    clearWatch(); prev.current = null;
    setPoints([]); setSpeed(0); setMaxSpeed(0); setDistance(0); setSeconds(0); setError(null);
    setStatus('idle');
  }, []);

  return { status, points, speed, maxSpeed, distance, seconds, error, start, pause, resume, stop, reset };
}
