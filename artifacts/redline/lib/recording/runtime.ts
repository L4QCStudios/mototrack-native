import { tr } from '@/lib/localization/runtime';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { RecordingEngine } from './engine';
import { repository } from './repository';
import { defaultDetails, type Draft, type Fix, type RideDetails } from './model';
import type { GeoPt } from '../types';
import { RECORDING_POWER, shouldRefreshRecordingUI } from '../power-policy';

export const RECORDING_TASK = 'redline-ride-location-v1';
export const recordingEngine = new RecordingEngine(repository);
type Snapshot = {
  owner: string | null; ready: boolean; draft: Draft | null; points: GeoPt[];
  busy: boolean; error: string | null; settingsAvailable: boolean;
  notice: string;
};
let snapshot: Snapshot = {
  owner: null, ready: false, draft: null, points: [], busy: false, error: null,
  settingsAvailable: false, notice: 'Checking recording support…',
};
let owner: string | null = null;
let epoch = 0;
let revoked = false;
let foreground: Location.LocationSubscription | null = null;
let backgroundAvailable = false;
let controls: Promise<unknown> = Promise.resolve();
let refreshes: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();
export const getRecordingSnapshot = () => snapshot;
export const subscribeRecording = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function publish(patch: Partial<Snapshot>) { snapshot = { ...snapshot, ...patch }; listeners.forEach(fn => fn()); }
function message(error: unknown) { return error instanceof Error ? error.message : 'Recording is unavailable. Please retry.'; }
const alive = (who: string, token: number) => owner === who && epoch === token;
function requireOwner(who: string) { if (who !== owner || !snapshot.ready) throw new Error('Wait for your recording to load, or sign in again.'); }
function serial<T>(fn: () => Promise<T>) {
  const result = controls.then(fn);
  controls = result.catch(() => {});
  return result;
}
async function refreshNow() {
  const who = owner;
  const token = epoch;
  const draft = who ? await repository.read(who) : null;
  const same = snapshot.owner === who && snapshot.draft?.id === draft?.id;
  const cached = same ? snapshot.points : [];
  const extra = draft ? await repository.points(draft.owner, draft.id, cached.length) : [];
  if (who === owner && token === epoch) publish({ owner: who, draft, points: draft ? [...cached, ...extra] : [] });
}
function refresh() {
  const pending = refreshes.then(refreshNow);
  refreshes = pending.catch(error => { publish({ error: message(error) }); });
  return pending;
}
recordingEngine.subscribe(() => {
  // Headless/background capture still commits every fix. Avoid reading and
  // copying the growing route just to render a screen nobody can see.
  if (shouldRefreshRecordingUI(AppState.currentState, listeners.size)) void refresh().catch(() => {});
});
async function serviceRunning() {
  return Platform.OS !== 'web' && await TaskManager.isAvailableAsync() && await Location.hasStartedLocationUpdatesAsync(RECORDING_TASK);
}
async function stopCapture() {
  foreground?.remove(); foreground = null;
  if (await serviceRunning()) await Location.stopLocationUpdatesAsync(RECORDING_TASK);
}
async function captureFailure(error: unknown) {
  revoked = true;
  const who = owner ?? await repository.activeOwner();
  let detail = message(error);
  try {
    if (who) {
      const draft = await repository.read(who);
      if (draft?.status === 'recording') await recordingEngine.pause(who, draft.id,
        'Recording stopped unexpectedly. Check location access and resume when ready.');
    }
  } catch { detail += ' The latest draft could not be written; check available device storage.'; }
  try { await stopCapture(); } catch { detail += ' Location service could not stop; disable location in system Settings.'; }
  publish({ error: detail, settingsAvailable: Platform.OS !== 'web' });
}

/** Registered at entry-module scope, so iOS/Android can launch it without mounting React. */
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(RECORDING_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(RECORDING_TASK, async ({ data, error }) => {
    if (error) { await captureFailure(new Error(error.message)); return; }
    if (revoked || !data?.locations?.length) return;
    try { await recordingEngine.accept(data.locations); }
    catch (failure) { await captureFailure(failure); }
  });
}

export function setRecordingOwner(next: string | null) {
  if (owner === next && snapshot.ready) return Promise.resolve();
  // Revoke stale async permission/start callbacks immediately, before queued cleanup.
  const token = ++epoch;
  owner = next;
  revoked = true;
  publish({ owner: next, draft: null, points: [], ready: false, error: null, busy: true });
  return serial(async () => {
    if (token !== epoch) return;
    try {
      backgroundAvailable = Platform.OS !== 'web' &&
        Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && await TaskManager.isAvailableAsync();
      const active = await repository.activeOwner();
      const running = await serviceRunning() || foreground !== null;
      if (active !== next || !next) await stopCapture();
      const draft = await recordingEngine.select(next, active === next && running);
      if (draft?.status !== 'recording') await stopCapture();
      if (token !== epoch) return;
      revoked = draft?.status !== 'recording';
      await refresh();
      publish({
        ready: true,
        notice: Platform.OS === 'web'
          ? 'Browser preview: foreground GPS only. Leaving this page or locking the phone pauses recording. Background recording requires an installed native build.'
          : !backgroundAvailable
            ? 'Expo Go: foreground GPS only. Switching apps or locking the phone pauses recording. Use an installed native build for background rides.'
            : 'Allow background location to record with your phone locked. Force-quitting, battery restrictions, or revoked permissions can stop recording.',
      });
    } catch (error) { await captureFailure(error); }
    finally { if (token === epoch) publish({ busy: false }); }
  });
}

async function permissions(): Promise<Draft['mode']> {
  if (Platform.OS !== 'web' && !await Location.hasServicesEnabledAsync()) throw new Error('Location services are off. Enable them in system Settings.');
  const foregroundPermission = await Location.requestForegroundPermissionsAsync();
  if (!foregroundPermission.granted) {
    publish({ settingsAvailable: Platform.OS !== 'web' && !foregroundPermission.canAskAgain });
    throw new Error('Location permission is required to record a ride. Allow location access, then try again.');
  }
  if (!backgroundAvailable) return 'foreground';
  const backgroundPermission = await Location.requestBackgroundPermissionsAsync();
  if (!backgroundPermission.granted) {
    publish({ settingsAvailable: Platform.OS !== 'web' });
    throw new Error('Background location was not allowed. In Settings, enable Always / Allow all the time for locked-screen rides, then retry.');
  }
  return 'background';
}
/** Read-only check: show the explanation before the OS prompts, not before every ride. */
export async function locationPrimerRequired() {
  const foregroundPermission = await Location.getForegroundPermissionsAsync();
  if (!foregroundPermission.granted) return true;
  return backgroundAvailable && !(await Location.getBackgroundPermissionsAsync()).granted;
}
async function beginCapture(who: string, token: number, mode: Draft['mode']) {
  if (!alive(who, token)) return;
  revoked = false;
  if (mode === 'background') {
    await Location.startLocationUpdatesAsync(RECORDING_TASK, {
      accuracy: Location.Accuracy.Highest, timeInterval: RECORDING_POWER.androidIntervalMs,
      distanceInterval: RECORDING_POWER.movementMeters,
      activityType: Location.ActivityType.AutomotiveNavigation, pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true, deferredUpdatesInterval: RECORDING_POWER.backgroundDeliveryMs,
      foregroundService: {
        notificationTitle: tr('MotoTrack is recording your ride'),
        notificationBody: tr('Location is being recorded. Open MotoTrack to pause or finish.'),
        killServiceOnDestroy: true,
      },
    });
  } else {
    if (AppState.currentState !== 'active') throw new Error('Return to the app before starting foreground recording.');
    foreground = await Location.watchPositionAsync({
      accuracy: Location.Accuracy.Highest, timeInterval: RECORDING_POWER.androidIntervalMs,
      distanceInterval: RECORDING_POWER.movementMeters,
    }, fix => {
      if (alive(who, token) && !revoked) void recordingEngine.accept([fix]).catch(captureFailure);
    });
  }
  if (!alive(who, token) || revoked) await stopCapture();
}
async function control(who: string, fn: (token: number) => Promise<void>) {
  return serial(async () => {
    try {
      requireOwner(who);
      publish({ busy: true, error: null, settingsAvailable: false });
      await fn(epoch);
      await refresh();
      return true;
    } catch (error) { publish({ error: message(error) }); return false; }
    finally { publish({ busy: false }); }
  });
}
export function startRecording(who: string, details: RideDetails = defaultDetails()) {
  return control(who, async token => {
    const mode = await permissions();
    if (!alive(who, token)) return;
    const id = 'rec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);
    const draft = await recordingEngine.start(who, id, mode, details);
    try { await beginCapture(who, token, mode); }
    catch (error) { await captureFailure(error); throw error; }
    // A failed service startup keeps a paused recoverable draft, never an orphaned timer.
    if (!alive(who, token)) await recordingEngine.pause(who, draft.id);
  });
}
export function resumeRecording(who: string, id: string) {
  return control(who, async token => {
    const mode = await permissions();
    if (!alive(who, token)) return;
    await recordingEngine.resume(who, id, mode);
    try { await beginCapture(who, token, mode); }
    catch (error) { await captureFailure(error); throw error; }
  });
}
export function haltRecording(who: string, id: string, finish: boolean) {
  if (who !== owner) return Promise.resolve(false);
  revoked = true;
  return control(who, async () => {
    try {
      if (finish) await recordingEngine.finish(who, id);
      else await recordingEngine.pause(who, id);
    } finally { await stopCapture(); }
  });
}
export function clearRecording(who: string, id: string) {
  if (who !== owner) return Promise.resolve(false);
  revoked = true;
  return control(who, async () => { await stopCapture(); await recordingEngine.clear(who, id); });
}
export async function updateRecordingDetails(who: string, id: string, details: Partial<RideDetails>) {
  requireOwner(who);
  try { await recordingEngine.details(who, id, details); }
  catch (error) { publish({ error: message(error) }); throw error; }
}
export async function prepareRecordingSave(who: string, id: string, payload: Record<string, unknown>) {
  requireOwner(who);
  const draft = await recordingEngine.prepareSave(who, id, payload);
  return draft.savePayload!;
}
/** Called before Clerk sign-out as well as by the auth identity bridge. */
export async function stopRecordingForSignOut() {
  const who = owner;
  revoked = true;
  ++epoch;
  await serial(async () => {
    try {
      const draft = who ? await repository.read(who) : null;
      if (who && draft?.status === 'recording') await recordingEngine.pause(who, draft.id, 'Recording stopped when you signed out. Resume or finish after signing back in.');
    } finally { await stopCapture(); }
  });
}
let reconcileQueued = false;
AppState.addEventListener('change', state => {
  const draft = snapshot.draft;
  if (!owner || !draft || !snapshot.ready) return;
  if (state !== 'active' && draft.mode === 'foreground' && draft.status === 'recording') {
    void haltRecording(owner, draft.id, false);
  } else if (state === 'active' && !reconcileQueued) {
    reconcileQueued = true;
    void serial(async () => {
      try {
        if (snapshot.draft?.status === 'recording' && snapshot.draft.mode === 'background') {
          if (!await serviceRunning() || !(await Location.getBackgroundPermissionsAsync()).granted || !await Location.hasServicesEnabledAsync()) {
            revoked = true;
            await stopCapture();
            await recordingEngine.select(owner, false);
          }
        }
        await refresh();
      } catch (error) { await captureFailure(error); }
      finally { reconcileQueued = false; }
    });
  }
});
