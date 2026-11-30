import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { Map as LeafletMap, CircleMarker } from 'leaflet';
import type { EventArea } from '@workspace/api-client-react';
import { C, M, radii, space } from '@workspace/mototrack-ui/components/native/theme';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import 'leaflet/dist/leaflet.css';

export type MeetingPoint = { lat: number; lng: number };
export function EventMeetingMap({ center, point, onPick, disabled, overview = false }: {
  center: EventArea; point: MeetingPoint | null; onPick: (point: MeetingPoint) => void; disabled?: boolean;
  overview?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const pick = useRef(onPick);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { pick.current = onPick; }, [onPick]);
  useEffect(() => {
    let live = true;
    setReady(false); setFailed(false);
    void import('leaflet').then(L => {
      if (!live || !container.current) return;
      const next = L.map(container.current, { scrollWheelZoom: false }).setView([center.lat, center.lng], overview ? 2 : 14);
      map.current = next;
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(next);
      tiles.on('tileerror', () => { if (live) setFailed(true); });
      next.on('click', e => pick.current({ lat: e.latlng.lat, lng: ((e.latlng.lng + 180) % 360 + 360) % 360 - 180 }));
      setReady(true);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; map.current?.remove(); map.current = null; marker.current = null; };
  }, [center.lat, center.lng, overview]);
  useEffect(() => {
    if (!ready || !map.current) return;
    marker.current?.remove(); marker.current = null;
    if (!point) return;
    let live = true;
    void import('leaflet').then(L => {
      if (!live || !map.current) return;
      marker.current?.remove();
      marker.current = L.circleMarker([point.lat, point.lng], {
        radius: M.routeDot, color: C.orange, fillColor: C.orange, fillOpacity: 1, weight: M.border,
      }).addTo(map.current);
    });
    return () => { live = false; };
  }, [ready, point?.lat, point?.lng]);
  return <View style={{ gap: space['2'] }}>
    <div ref={container} aria-label="Event area" style={{
      height: M.mapHeight, width: '100%', borderRadius: radii.card, isolation: 'isolate',
      pointerEvents: disabled ? 'none' : 'auto', backgroundColor: C.garage,
    }} />
    {failed ? <Message text="Map unavailable. Enter the meeting coordinates below." /> : null}
  </View>;
}
