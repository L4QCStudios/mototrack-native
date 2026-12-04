type Measurement = number | null | undefined;
const measured = (value: Measurement): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** GPS supplies metres per second; one international mile is exactly 1609.344m. */
export const mphFromMps = (speed: number) => speed * 3600 / 1609.344;

/** Recording time includes stops but excludes manual pauses. Never average samples. */
export function averageMph(miles: Measurement, seconds: Measurement): number | null {
  return measured(miles) && measured(seconds) && seconds > 0 ? miles * 3600 / seconds : null;
}

/** Exclude incomplete pairs rather than mixing distance with another ride's time. */
export function periodAverageMph(rides: readonly { distance_mi?: Measurement; duration_min?: Measurement }[]) {
  let miles = 0, seconds = 0;
  for (const ride of rides) {
    if (!measured(ride.distance_mi) || !measured(ride.duration_min) || ride.duration_min <= 0) continue;
    miles += ride.distance_mi;
    seconds += ride.duration_min * 60;
  }
  return averageMph(miles, seconds);
}

/** Round only for presentation, never before saving. A measured zero is valid. */
export const formatSpeed = (speed: Measurement, locale = 'en-US') => measured(speed)
  ? new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(speed) : 'N/A';

/** m:ss below an hour, h:mm:ss above; stored duration remains fractional minutes. */
export function formatRideTime(minutes: Measurement, shared = false) {
  if (!measured(minutes)) return 'N/A';
  // The server intentionally coarsens non-owner summaries; do not imply exact seconds.
  if (shared) return `~${Math.round(minutes)}m`;
  const seconds = Math.round(minutes * 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const tail = `${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
  return hours ? `${hours}:${tail}` : `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}
