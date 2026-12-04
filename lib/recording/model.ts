import { DEFAULT_RIDE_TYPE, type GeoPt, type Visibility } from '../types';
import { mphFromMps } from '../ride-metrics';

export type RecStatus = 'idle' | 'recording' | 'paused' | 'finished';
export type RideDetails = {
  title: string; type: string; bikeSel: string | null; weather: string;
  cond: string; notes: string; photos: string[]; visibility: Visibility;
  groupId: string | null; eventId: string | null;
};
export const defaultDetails = (): RideDetails => ({
  title: '', type: DEFAULT_RIDE_TYPE, bikeSel: null, weather: 'Clear', cond: 'Dry',
  notes: '', photos: [], visibility: 'crew', groupId: null, eventId: null,
});
export type Draft = {
  version: 1; owner: string; id: string; revision: number; startedAt: number;
  status: Exclude<RecStatus, 'idle'>; mode: 'foreground' | 'background';
  activeMs: number; activeSince: number | null; lastFixAt: number;
  lastPoint: GeoPt | null; pointCount: number; distance: number;
  lastSample?: GeoPt | null; metricPointCount?: number;
  speed: number; maxSpeed: number; hasSpeedSamples?: boolean; breakNext: boolean;
  details: RideDetails; savePayload: Record<string, unknown> | null;
  interruption: string | null;
};
export type Fix = { timestamp: number; coords: {
  latitude: number; longitude: number; accuracy?: number | null; speed?: number | null; heading?: number | null;
} };
export type RecordingRepository = {
  activeOwner(): Promise<string | null>;
  activate(owner: string | null): Promise<void>;
  read(owner: string): Promise<Draft | null>;
  points(owner: string, id: string, after?: number): Promise<GeoPt[]>;
  write(draft: Draft, append: GeoPt[], expectedRevision: number | null): Promise<void>;
  remove(owner: string, id: string): Promise<void>;
};

export function elapsedSeconds(draft: Draft | null, now: number): number {
  return draft ? Math.floor((draft.activeMs + (draft.activeSince === null ? 0 : Math.max(0, now - draft.activeSince))) / 1000) : 0;
}
/** Old drafts remain readable; never mistake missing sensor data for a measured zero. */
export function recordedPeakMph(draft: Draft | null): number | null {
  if (!draft) return null;
  const legacySample = draft.lastSample?.speed ?? draft.lastPoint?.speed;
  const known = draft.hasSpeedSamples ?? (draft.maxSpeed > 0 ||
    (typeof legacySample === 'number' && Number.isFinite(legacySample) && legacySample >= 0 && mphFromMps(legacySample) <= 225));
  return known && Number.isFinite(draft.maxSpeed) && draft.maxSpeed >= 0 ? draft.maxSpeed : null;
}
export function newDraft(owner: string, id: string, now: number, mode: Draft['mode'], details = defaultDetails()): Draft {
  return {
    version: 1, owner, id, revision: 0, startedAt: now, status: 'recording', mode,
    activeMs: 0, activeSince: now, lastFixAt: 0, lastPoint: null, lastSample: null, pointCount: 0, metricPointCount: 0,
    distance: 0, speed: 0, maxSpeed: 0, hasSpeedSamples: false, breakNext: true, details, savePayload: null, interruption: null,
  };
}
export function halt(draft: Draft, now: number, status: 'paused' | 'finished', interruption: string | null = null): Draft {
  return {
    ...draft, revision: draft.revision + 1, status, speed: 0, breakNext: true,
    activeMs: draft.activeMs + (draft.activeSince === null ? 0 : Math.max(0, now - draft.activeSince)),
    activeSince: null, interruption,
  };
}
const radians = (x: number) => x * Math.PI / 180;
function miles(a: GeoPt, b: GeoPt) {
  const h = Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 7917.6 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Uses the fix's native timestamp, never the time a delayed batch reaches JS. */
export function ingest(draft: Draft, fixes: Fix[], now: number): { draft: Draft; append: GeoPt[] } {
  if (draft.status !== 'recording' || draft.activeSince === null) return { draft, append: [] };
  let next = { ...draft };
  const append: GeoPt[] = [];
  for (const fix of [...fixes].sort((a, b) => a.timestamp - b.timestamp)) {
    if (next.pointCount >= 100000) break;
    const { latitude: lat, longitude: lng, accuracy, speed, heading } = fix.coords;
    const t = fix.timestamp;
    if (![lat, lng, t].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 ||
        t < draft.activeSince || t <= next.lastFixAt || t > now + 5000 ||
        (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 50)) continue;
    // A long gap is unknown travel, not a straight-line ride through buildings.
    const separated = next.breakNext || (next.lastFixAt > 0 && t - next.lastFixAt > 120000);
    const point: GeoPt = { lat, lng, t, ...(accuracy == null ? {} : { accuracy }),
      ...(Number.isFinite(speed) && speed! >= 0 && speed! <= 100.584 ? { speed: speed! } : {}),
      ...(Number.isFinite(heading) && heading! >= 0 && heading! <= 360 ? { heading: heading! } : {}),
      ...(separated ? { breakBefore: true } : {}) };
    const delta = next.lastPoint && !separated ? miles(next.lastPoint, point) : 0;
    // Reject impossible jumps (> 225 mph); a subsequent valid fix can still recover.
    const previous = next.lastSample ?? next.lastPoint;
    if (!separated && previous && miles(previous, point) / Math.max((t - previous.t) / 3600000, 1 / 3600000) > 225) continue;
    next.lastFixAt = t;
    const speedValid = typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 && mphFromMps(speed) <= 225;
    next.hasSpeedSamples = recordedPeakMph(next) !== null || speedValid;
    next.speed = speedValid ? mphFromMps(speed!) : 0;
    next.maxSpeed = Math.max(next.maxSpeed, next.speed);
    if (!next.lastPoint || separated || delta > 0.002) {
      next.distance += delta;
      next.lastPoint = point;
      next.metricPointCount = (next.metricPointCount ?? draft.pointCount) + 1;
    }
    // Retain every valid delivered fix for short passes; native sampling stays 2s/5m.
    // Metric anchor is independent so stationary jitter does not inflate mileage.
    next.pointCount++;
    next.breakNext = false;
    append.push(point);
    next.lastSample = point;
  }
  if (next.lastFixAt !== draft.lastFixAt) next.revision++;
  else next = draft;
  return { draft: next, append };
}
