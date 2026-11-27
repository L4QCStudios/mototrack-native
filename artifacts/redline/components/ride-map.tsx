import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { RoutePreview, type TracePoint } from '@workspace/mototrack-ui/components/native/route-preview';
import { M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import type { RoutePoint } from '@/lib/types';
import { displayLines } from '@/lib/map-geometry';

export type MapZone = { lat: number; lng: number; radius_m: number };
export type RideMapProps = {
  points: RoutePoint[]; routes?: RoutePoint[][]; live?: boolean; lite?: boolean; height?: number;
  /** Owner-only private zone circle (privacy settings). */
  zone?: MapZone | null;
  /** Tap/long-press picker; when set the map is interactive even without a route. */
  onPick?: (p: { lat: number; lng: number }) => void;
};

/** Web fallback: no map tiles in the browser. Shows the real recorded GPS outline, honestly labelled. */
export function RideMap({ points, routes, live, height = M.mapHeight, zone, onPick }: RideMapProps) {
  const trace = useMemo<TracePoint[]>(() => {
    // Shared lines are already server-bounded and privacy-trimmed. Do not create new chords.
    const all = points[0] && 't' in points[0] ? displayLines(points, routes) : [points, ...(routes ?? [])].filter(r => r.length > 0);
    const flat = all.flat().filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (flat.length < 2) return [];
    const lats = flat.map((p) => p.lat); const lngs = flat.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const sLat = maxLat - minLat || 0.0001, sLng = maxLng - minLng || 0.0001;
    return all.flatMap((r) => r.filter((p) => Number.isFinite(p.lat)).map((p, i) => ({
      x: (p.lng - minLng) / sLng, y: 1 - (p.lat - minLat) / sLat, ...(p.breakBefore || i === 0 ? { breakBefore: true } : {}),
    })));
  }, [points, routes]);
  if (onPick || zone) {
    return <Text style={s.hint}>Map picking works in the MotoTrack phone app. Enter the zone centre coordinates below instead.</Text>;
  }
  return (
    <View style={{ gap: space['2'] }}>
      <RoutePreview points={trace} live={live} height={height} emptyLabel="No GPS route recorded for this ride" />
      <Text style={s.hint}>Real maps open in the MotoTrack phone app. This outline is your recorded GPS route.</Text>
    </View>
  );
}

export default RideMap;
