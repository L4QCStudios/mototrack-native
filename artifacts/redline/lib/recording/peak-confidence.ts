import type { GeoPt } from '../types';
import { mphFromMps } from '../ride-metrics';

export type PeakConfidence = 'unavailable' | 'unknown' | 'supported' | 'isolated' | 'poor-quality';

const validSpeed = (speed: number | null | undefined): speed is number =>
  typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 && mphFromMps(speed) <= 225;
const goodFix = (point: GeoPt) => typeof point.accuracy === 'number' &&
  Number.isFinite(point.accuracy) && point.accuracy >= 0 && point.accuracy <= 25;

/**
 * Advisory only, not a calibrated sensor verdict. Accepted fixes up to 50m remain
 * untouched; this stricter 25m quality proxy is only for confidence presentation.
 * A nearby reading (within 6s and 30% / 3m/s) corroborates a brief peak, provided
 * the change is <= 6m/s². Never bridge pauses, gaps, or missing speed readings.
 * No raw peak evidence (old/expired/private summary) means unknown, not verified.
 */
export function peakConfidence(peakMph: number | null | undefined, points: readonly GeoPt[] = []): PeakConfidence {
  if (typeof peakMph !== 'number' || !Number.isFinite(peakMph) || peakMph < 0) return 'unavailable';
  const ordered = [...points].sort((a, b) => a.t - b.t);
  let found = false, goodPeak = false;
  for (let i = 0; i < ordered.length; i++) {
    const point = ordered[i]!;
    if (!Number.isFinite(point.t) || !validSpeed(point.speed) ||
        Math.abs(mphFromMps(point.speed) - peakMph) > 0.05) continue;
    found = true;
    if (!goodFix(point)) continue;
    goodPeak = true;
    // A genuine stationary reading is not a sensor spike.
    if (peakMph === 0) return 'supported';
    for (const j of [i - 1, i + 1]) {
      const neighbor = ordered[j];
      if (!neighbor || !Number.isFinite(neighbor.t) || !validSpeed(neighbor.speed) || !goodFix(neighbor)) continue;
      if ((j < i ? point : neighbor).breakBefore) continue;
      const seconds = Math.abs(point.t - neighbor.t) / 1000;
      const difference = Math.abs(point.speed - neighbor.speed);
      if (seconds > 0 && seconds <= 6 && difference <= Math.max(3, point.speed * 0.3) &&
          difference / seconds <= 6) return 'supported';
    }
  }
  return !found ? 'unknown' : goodPeak ? 'isolated' : 'poor-quality';
}

export function peakConfidenceMessage(confidence: PeakConfidence): string | null {
  switch (confidence) {
    case 'isolated':
      return 'Top speed may be inaccurate: the peak GPS reading has no nearby supporting speed reading. The measured peak is unchanged.';
    case 'poor-quality':
      return 'Top speed may be inaccurate: the peak GPS reading has low or unknown location accuracy. The measured peak is unchanged.';
    case 'unknown':
      return 'Top speed confidence unavailable: the original GPS speed readings are not available in this view.';
    default:
      return null;
  }
}
