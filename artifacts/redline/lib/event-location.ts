import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import { getEventAreas, type EventArea } from '@workspace/api-client-react';
import { getRecordingSnapshot } from './recording/runtime';

let positionRequest: Promise<Location.LocationObject> | null = null;
let recentPosition: Location.LocationObject | null = null;
async function currentPosition() {
  if (recentPosition && Date.now() - recentPosition.timestamp < 120000) return recentPosition;
  if (positionRequest) return positionRequest;
  if (AppState.currentState !== 'active') throw new Error('Open MotoTrack to refresh your area.');
  const request = (async () => {
    const cached = Platform.OS === 'web' ? null : await Location.getLastKnownPositionAsync({ maxAge: 120000, requiredAccuracy: 5000 });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const fix = cached ?? await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Location is taking too long. Retry or choose a city.')), 15000); }),
      ]);
      recentPosition = fix; return fix;
    } finally { clearTimeout(timer); }
  })();
  positionRequest = request;
  try { return await request; }
  finally { if (positionRequest === request) positionRequest = null; }
}

export async function currentEventArea(ask: boolean, owner: string | null): Promise<EventArea> {
  if (AppState.currentState !== 'active') throw new Error('Open MotoTrack to refresh your area.');
  const snapshot = getRecordingSnapshot();
  const recording = snapshot.owner === owner && snapshot.draft &&
    (snapshot.draft.status === 'recording' || snapshot.draft.status === 'paused');
  let point: { lat: number; lng: number } | undefined;
  if (recording) {
    const fix = snapshot.draft!.lastSample ?? snapshot.draft!.lastPoint;
    if (!fix || Date.now() - fix.t > 120000) throw new Error('Waiting for a recent ride GPS fix. Retry or choose a city.');
    point = fix; // Never start a second GPS request during a recording.
  } else {
    const permission = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
    if (!permission.granted) throw Object.assign(new Error('Allow location or choose a city to find nearby events.'), {
      settingsAvailable: !permission.canAskAgain,
    });
    const fix = await currentPosition();
    point = { lat: fix.coords.latitude, lng: fix.coords.longitude };
  }
  // Approximate area only: do not upload a precise home/phone location or store a travel history.
  const result = await getEventAreas({ lat: Math.round(point.lat * 100) / 100, lng: Math.round(point.lng * 100) / 100 },
    { signal: AbortSignal.timeout(10000) });
  if (!result.items[0]) throw new Error('Could not find this area. Choose a city instead.');
  return result.items[0];
}
