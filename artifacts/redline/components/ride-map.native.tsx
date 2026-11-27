import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_DEFAULT, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';
import { PulseDot, useReducedMotion } from '@workspace/mototrack-ui/components/native/loading';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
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

/** Android Google map style derived from MotoTrack brand tokens (asphalt/garage/border/muted). */
const DARK_STYLE = [
  { elementType: 'geometry', stylers: [{ color: C.asphalt }] },
  { elementType: 'labels.text.fill', stylers: [{ color: C.muted }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: C.asphalt }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: C.garage }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: C.border }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: C.border }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: C.garage }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

const valid = (p: RoutePoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng);
/** Split on breakBefore so pauses/GPS gaps/privacy trims are never bridged. */
function segments(points: RoutePoint[]): LatLng[][] {
  const out: LatLng[][] = [];
  let cur: LatLng[] = [];
  for (const p of points) {
    if (!valid(p)) continue;
    if (p.breakBefore && cur.length) { out.push(cur); cur = []; }
    cur.push({ latitude: p.lat, longitude: p.lng });
  }
  if (cur.length) out.push(cur);
  return out;
}

function useForeground() {
  const [fg, setFg] = useState(AppState.currentState === 'active');
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => setFg(st === 'active')); return () => sub.remove(); }, []);
  return fg;
}

/** Real native map. Draws already-recorded points only; never starts a location watcher. */
export function RideMap({ points, routes, live, lite, height = M.mapHeight, zone, onPick }: RideMapProps) {
  const ref = useRef<MapView>(null);
  const fg = useForeground();
  const reduced = useReducedMotion();
  const [following, setFollowing] = useState(true);
  const all = useMemo(() => points[0] && 't' in points[0]
    ? displayLines(points, routes) : [points, ...(routes ?? [])].filter(r => r.length > 0), [points, routes]);
  const segs = useMemo(() => all.flatMap(segments).filter((sg) => sg.length > 1), [all]);
  const coords = useMemo(() => segs.flat(), [segs]);
  const own = useMemo(() => points.filter(valid), [points]);
  const start = own[0];
  const end = own[own.length - 1];
  const fit = () => {
    if (!ref.current) return;
    if (zone) { const d = (zone.radius_m / 111000) * 3; ref.current.animateToRegion({ latitude: zone.lat, longitude: zone.lng, latitudeDelta: d, longitudeDelta: d }, 300); return; }
    if (coords.length === 0) return;
    if (live && end) { if (following) ref.current.animateCamera({ center: { latitude: end.lat, longitude: end.lng } }, { duration: reduced ? 0 : 400 }); return; }
    const pad = space['8'];
    ref.current.fitToCoordinates(coords, { edgePadding: { top: pad, right: pad, bottom: pad, left: pad }, animated: false });
  };
  const lastKey = zone ? zone.lat + ',' + zone.lng + ',' + zone.radius_m : live && end ? end.lat + ',' + end.lng : String(coords.length);
  useEffect(() => { fit(); }, [lastKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (coords.length === 0 && !(live && end) && !zone && !onPick) {
    return (
      <View style={{ height, borderRadius: radii.card, backgroundColor: C.garage, borderWidth: M.border, borderColor: C.border, alignItems: 'center', justifyContent: 'center', padding: space['4'] }}>
        <Text style={s.hint}>{live ? 'Waiting for the first GPS fix' : 'No GPS route recorded for this ride'}</Text>
      </View>
    );
  }
  const initial = zone ?? end ?? start;
  const pick = onPick ? (e: { nativeEvent: { coordinate: LatLng } }) => onPick({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude }) : undefined;
  return (
    <View style={{ height, borderRadius: radii.card, overflow: 'hidden', borderWidth: M.border, borderColor: C.border, backgroundColor: C.asphalt }}
      accessibilityLabel={onPick ? 'Map: tap or long-press to place the zone centre' : live ? 'Live ride map' : 'Ride route map'}>
      <MapView
        ref={ref}
        style={{ flex: 1 }}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
        userInterfaceStyle="dark"
        customMapStyle={Platform.OS === 'android' ? DARK_STYLE : undefined}
        liteMode={Platform.OS === 'android' && !!lite && !onPick}
        initialRegion={initial ? { latitude: initial.lat, longitude: initial.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 } : undefined}
        onPress={pick}
        onLongPress={pick}
        onPanDrag={() => { if (live) setFollowing(false); }}
        onMapReady={fit}
        scrollEnabled={!lite || !!onPick}
        zoomEnabled={!lite || !!onPick}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsUserLocation={false}
        showsPointsOfInterests={false}
        showsCompass={false}
        pointerEvents={lite && !onPick ? 'none' : 'auto'}
      >
        {zone ? <Circle center={{ latitude: zone.lat, longitude: zone.lng }} radius={zone.radius_m} strokeColor={C.orange} strokeWidth={M.border * 2} fillColor={C.orange + '33'} /> : null}
        {zone ? (
          <Marker coordinate={{ latitude: zone.lat, longitude: zone.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} accessibilityLabel="Zone centre">
            <View style={{ width: M.routeDot * 2, height: M.routeDot * 2, borderRadius: radii.pill, backgroundColor: C.orange, borderWidth: M.border, borderColor: C.asphalt }} />
          </Marker>
        ) : null}
        {segs.map((sg, i) => (
          <Polyline key={i} coordinates={sg} strokeColor={C.teal} strokeWidth={M.routeWidth} lineCap="round" lineJoin="round" />
        ))}
        {start ? (
          <Marker coordinate={{ latitude: start.lat, longitude: start.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} accessibilityLabel="Start">
            <View style={{ width: M.routeDot * 2, height: M.routeDot * 2, borderRadius: radii.pill, backgroundColor: C.success, borderWidth: M.border, borderColor: C.asphalt }} />
          </Marker>
        ) : null}
        {!live && end && own.length > 1 ? (
          <Marker coordinate={{ latitude: end.lat, longitude: end.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} accessibilityLabel="Finish">
            <View style={{ width: M.routeDot * 2, height: M.routeDot * 2, borderRadius: radii.pill, backgroundColor: C.chalk, borderWidth: M.border, borderColor: C.asphalt }} />
          </Marker>
        ) : null}
        {live && end ? (
          <Marker coordinate={{ latitude: end.lat, longitude: end.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={fg && !reduced} accessibilityLabel="Your position">
            {fg ? <PulseDot size={M.routeDot * 3} /> : <View style={{ width: M.routeDot * 2, height: M.routeDot * 2, borderRadius: radii.pill, backgroundColor: C.chalk }} />}
          </Marker>
        ) : null}
      </MapView>
      {live && end ? <View style={{ position: 'absolute', top: space['3'], right: space['3'] }}>
        <Button label="Recenter" icon="crosshair" size="sm" variant="outline" onPress={() => {
          setFollowing(true); ref.current?.animateCamera({ center: { latitude: end.lat, longitude: end.lng } }, { duration: reduced ? 0 : 300 });
        }} />
      </View> : null}
    </View>
  );
}

export default RideMap;
