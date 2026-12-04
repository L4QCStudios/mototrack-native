import { useAuth } from '@clerk/expo';
import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { GeoPt } from '../types';
import { defaultDetails, elapsedSeconds, type RecStatus } from './model';
import { startRecordingClock } from '../power-policy';
import {
  clearRecording, getRecordingSnapshot, haltRecording, prepareRecordingSave,
  resumeRecording, setRecordingOwner, startRecording, subscribeRecording, updateRecordingDetails,
} from './runtime';

function useRecorderValue() {
  const { isLoaded, userId } = useAuth();
  const snapshot = useSyncExternalStore(subscribeRecording, getRecordingSnapshot, getRecordingSnapshot);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (isLoaded) void setRecordingOwner(userId ?? null); }, [isLoaded, userId]);
  const safe = isLoaded && !!userId && snapshot.owner === userId;
  const draft = safe ? snapshot.draft : null;
  const points: GeoPt[] = safe ? snapshot.points : [];
  // No global once-per-second rerenders while idle, paused, finished or pocketed.
  // Native GPS and the timestamp-based duration continue independently.
  useEffect(() => startRecordingClock(AppState, draft?.status ?? 'idle', () => setNow(Date.now())),
    [draft?.id, draft?.status, userId]);
  const action = (fn: (owner: string, id: string) => Promise<boolean>) => () =>
    userId && draft ? fn(userId, draft.id) : Promise.resolve(false);
  return {
    draft, points, status: (draft?.status ?? 'idle') as RecStatus,
    ready: safe && snapshot.ready, busy: snapshot.busy,
    seconds: elapsedSeconds(draft, Math.max(now, Date.now())),
    distance: draft?.distance ?? 0, speed: draft?.speed ?? 0, maxSpeed: draft?.maxSpeed ?? 0,
    details: draft?.details ?? defaultDetails(), error: safe ? snapshot.error : null,
    notice: snapshot.notice, settingsAvailable: safe && snapshot.settingsAvailable,
    start: (details = defaultDetails()) => userId ? startRecording(userId, details) : Promise.resolve(false),
    pause: action((who, id) => haltRecording(who, id, false)),
    resume: action(resumeRecording),
    stop: action((who, id) => haltRecording(who, id, true)),
    reset: action(clearRecording),
    updateDetails: (details: Partial<ReturnType<typeof defaultDetails>>) => userId && draft ? updateRecordingDetails(userId, draft.id, details) : Promise.resolve(),
    prepareSave: (payload: Record<string, unknown>) => {
      if (!userId || !draft) throw new Error('No recording is ready to save.');
      return prepareRecordingSave(userId, draft.id, payload);
    },
  };
}
type Recorder = ReturnType<typeof useRecorderValue>;
const RecordingContext = createContext<Recorder | null>(null);
export function RecordingProvider({ children }: { children: React.ReactNode }) {
  const recorder = useRecorderValue();
  return <RecordingContext.Provider value={recorder}>{children}</RecordingContext.Provider>;
}
export function useRecording() {
  const recorder = useContext(RecordingContext);
  if (!recorder) throw new Error('RecordingProvider is required.');
  return recorder;
}
