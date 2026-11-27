import type { RecStatus } from './recording/model';

/** Best-available GPS, not coarse/cell-only location. OS intervals are requests, not guarantees. */
export const RECORDING_POWER = {
  androidIntervalMs: 2000,
  movementMeters: 5,
  // Keep the existing delivery window: don't hold an extra 10–30s of a ride in RAM.
  backgroundDeliveryMs: 1000,
} as const;

type ActivityState = string | null | undefined;
type ActivitySource = {
  readonly currentState: ActivityState;
  addEventListener(event: 'change', listener: (state: string) => void): { remove(): void };
};

/** Rendering is optional; writing captured fixes to the durable journal is not. */
export function shouldRefreshRecordingUI(state: ActivityState, subscribers: number) {
  return state === 'active' && subscribers > 0;
}

/** Wall-clock ride duration is independent of these cosmetic display ticks. */
export function startRecordingClock(activity: ActivitySource, status: RecStatus, tick: () => void) {
  if (status !== 'recording') return () => {};
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const sync = (state: ActivityState) => {
    stop();
    if (state === 'active') {
      tick();
      timer = setInterval(tick, 1000);
    }
  };
  const subscription = activity.addEventListener('change', sync);
  sync(activity.currentState);
  return () => { stop(); subscription.remove(); };
}

/** Native React Query needs an AppState bridge; web keeps its built-in visibility handler. */
export function bindNativeQueryFocus(activity: ActivitySource, setFocused: (focused: boolean | undefined) => void) {
  const sync = (state: ActivityState) => setFocused(state == null ? undefined : state === 'active');
  const subscription = activity.addEventListener('change', sync);
  sync(activity.currentState);
  return () => { subscription.remove(); setFocused(undefined); };
}

/** Eligibility is still checked on Start and after saves; no periodic radio use mid-ride. */
export function allowancePollInterval(enabled: boolean, active: boolean, status: RecStatus): number | false {
  return enabled && active && status !== 'recording' ? 15000 : false;
}
