import { Feather } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetDiscoveryStateQueryKey, getGetRiderAchievementsQueryKey, useGetDiscoveryState, useGetRiderAchievements, useProcessDiscovery,
  type DiscoveryMap, type DiscoverySummary,
} from '@workspace/api-client-react';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Body, Button, Caps, Mono, Panel, s, tap, warn } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { errMsg } from '@/lib/data';
import { fmtNum } from '@/lib/geo';

const C = colors.dark;

/** Discovery prefix shared by state, nearby and achievements query keys. */
export const DISCOVERY_PREFIX = getGetDiscoveryStateQueryKey()[0];
export const isDiscoveryKey = (k: readonly unknown[]) => String(k[0] ?? '').startsWith(DISCOVERY_PREFIX);

/** Owner discovery state. Polls every ~5s only while jobs are pending and the app is in the foreground. */
export function useDiscoveryState() {
  const { isLoaded, userId } = useAuth();
  const qc = useQueryClient();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  const enabled = isLoaded && !!userId;
  const q = useGetDiscoveryState({ query: {
    queryKey: getGetDiscoveryStateQueryKey(), enabled, staleTime: 4000,
    refetchInterval: (query) => (active && (query.state.data?.pending_count ?? 0) > 0 ? 5000 : false),
    refetchIntervalInBackground: false,
  } });
  // When work finishes, road highlights and public achievements may have changed.
  const last = useRef<{ pending: number; meters: number } | null>(null);
  const pending = q.data?.pending_count;
  const meters = q.data?.summary.meters;
  useEffect(() => {
    if (pending === undefined || meters === undefined) return;
    const prev = last.current;
    if (prev && (pending < prev.pending || meters !== prev.meters)) {
      void qc.invalidateQueries({ predicate: (x) => isDiscoveryKey(x.queryKey) && x.queryKey[0] !== DISCOVERY_PREFIX });
    }
    last.current = { pending, meters };
  }, [pending, meters, qc]);
  return { ...q, data: enabled ? q.data : undefined, enabled };
}

/* ---------------- Achievements ---------------- */

export function AchievementsCard({ summary, title = 'Road discovery', owner }: { summary: DiscoverySummary; title?: string; owner?: boolean }) {
  const t = useColors();
  const earned = summary.badges.filter((b) => b.earned);
  const pct = Math.max(0, Math.min(1, summary.progress));
  return (
    <Panel style={{ gap: 12 }} testID={owner ? 'achievements-owner' : 'achievements-public'} onPress={owner ? () => router.push('/discovery') : undefined}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.foreground }}>{title}</Caps>
        {owner ? <Caps color={t.primary} style={{ fontSize: 10 }}>Open map</Caps> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <View><Mono size={22} accent>{fmtNum(summary.miles, 1)}</Mono><Caps style={{ fontSize: 10 }}>Unique miles</Caps></View>
        <View><Mono size={22}>{fmtNum(summary.points, 0)}</Mono><Caps style={{ fontSize: 10 }}>Points</Caps></View>
      </View>
      {summary.next_badge_miles != null ? (
        <View style={{ gap: 4 }}>
          <Text style={s.hint}>Next badge at {summary.next_badge_miles} unique {summary.next_badge_miles === 1 ? 'mile' : 'miles'}</Text>
          <View style={{ height: 4, backgroundColor: C.secondary }}><View style={{ height: 4, width: Math.max(2, pct * 100) + '%', backgroundColor: t.primary }} /></View>
        </View>
      ) : <Text style={s.hint}>Every badge earned. Keep exploring.</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {summary.badges.map((b) => (
          <View key={b.id} testID={'badge-' + b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, borderColor: b.earned ? t.primary : C.border, backgroundColor: b.earned ? t.primary + '1f' : 'transparent', opacity: b.earned ? 1 : 0.55 }}>
            <Feather name={b.earned ? 'award' : 'lock'} size={11} color={b.earned ? t.primary : C.mutedForeground} />
            <Text style={[s.caps, { fontSize: 10, color: b.earned ? t.primary : C.mutedForeground }]}>{b.title}</Text>
          </View>
        ))}
      </View>
      {earned.length === 0 ? <Text style={s.hint}>No badges yet. The first one comes after 1 unique mile.</Text> : null}
    </Panel>
  );
}

export function OwnerAchievements() {
  const q = useDiscoveryState();
  if (!q.enabled || q.isError || !q.data) return null;
  return <AchievementsCard summary={q.data.summary} owner />;
}

/** Public profile: only the server's public summary, never geometry or owner state. */
export function PublicAchievements({ riderId }: { riderId: string }) {
  const q = useGetRiderAchievements(riderId, { query: { queryKey: getGetRiderAchievementsQueryKey(riderId), enabled: !!riderId, staleTime: 60000, retry: 1 } });
  if (!q.data) return null;
  return <AchievementsCard summary={q.data} title="Roads discovered" />;
}

/* ---------------- Ride detail status (owner only) ---------------- */

const STATUS_COPY = { pending: 'Queued for discovery', processing: 'Matching roads now', complete: 'Discovery complete', no_route: 'No route to match' } as const;

export function RideDiscoveryStatus({ rideId }: { rideId: string }) {
  const t = useColors();
  const q = useDiscoveryState();
  const proc = useProcessDiscovery();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const job = q.data?.jobs.find((j) => j.ride_id === rideId);
  if (!q.data) return null;
  const retry = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await proc.mutateAsync({ data: { ride_id: rideId } });
      setMsg(r.message);
      await qc.invalidateQueries({ predicate: (x) => isDiscoveryKey(x.queryKey) });
    } catch (e) { setMsg(errMsg(e, 'Could not queue discovery.')); warn(); } finally { setBusy(false); }
  };
  if (!job) {
    return (
      <Panel style={{ gap: 8 }} testID="ride-discovery-status">
        <Caps style={{ color: C.foreground }}>Road discovery</Caps>
        <Body muted>This ride isn't in your recent matching list. You can queue its GPS route for road matching.</Body>
        {msg ? <Text style={s.hint}>{msg}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button size="sm" variant="outline" icon="map" label="Open discovery" onPress={() => router.push('/discovery')} testID="ride-open-discovery" />
          <Button size="sm" variant="outline" icon="git-commit" label="Match GPS route" loading={busy} disabled={busy} onPress={retry} testID="ride-discovery-match" />
        </View>
      </Panel>
    );
  }
  const waiting = job.status === 'pending' || job.status === 'processing';
  return (
    <Panel style={{ gap: 8 }} testID="ride-discovery-status">
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.foreground }}>Road discovery</Caps>
        <Caps color={waiting ? C.warning : job.status === 'complete' ? t.primary : C.mutedForeground} style={{ fontSize: 10 }}>{STATUS_COPY[job.status]}</Caps>
      </View>
      <Body muted>{job.status === 'complete' ? (job.new_meters > 0 ? fmtNum(job.new_meters / 1609.344, 2) + ' new unique miles from this ride.' : 'No new roads on this one. Familiar streets count too.') : job.message}</Body>
      {msg ? <Text style={s.hint}>{msg}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button size="sm" variant="outline" icon="map" label="Open discovery" onPress={() => router.push('/discovery')} testID="ride-open-discovery" />
        {job.status === 'pending' ? <Button size="sm" variant="outline" icon="refresh-cw" label="Retry" loading={busy} disabled={busy} onPress={retry} testID="ride-discovery-retry" /> : null}
      </View>
    </Panel>
  );
}

/* ---------------- Vector street map ---------------- */

const EARTH_M = 6371008.8;
const NICE = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000];

/**
 * Local equirectangular projection around the bounds' center latitude.
 * x is scaled by cos(lat0) so distances are true in both axes at city scale.
 */
function projector(bounds: DiscoveryMap['bounds'], w: number, h: number, zoom: number, pan: { x: number; y: number }) {
  const lat0 = ((bounds.north + bounds.south) / 2) * Math.PI / 180;
  const k = Math.cos(lat0);
  const spanX = Math.max(1e-9, (bounds.east - bounds.west) * k);
  const spanY = Math.max(1e-9, bounds.north - bounds.south);
  const base = Math.min(w / spanX, h / spanY);
  const scale = base * zoom; // px per projected degree
  const cx = (bounds.east + bounds.west) / 2;
  const cy = (bounds.north + bounds.south) / 2;
  const project = (p: { lat: number; lng: number }) => ({
    x: w / 2 + ((p.lng - cx) * k) * scale + pan.x,
    y: h / 2 - (p.lat - cy) * scale + pan.y,
  });
  const metersPerPx = (Math.PI / 180) * EARTH_M / scale;
  return { project, metersPerPx };
}

export function StreetMap({ map, height = 360, here }: { map: DiscoveryMap; height?: number; here?: { lat: number; lng: number } | null }) {
  const t = useColors();
  const [w, setW] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  useEffect(() => { setZoom(1); setPan({ x: 0, y: 0 }); }, [map.fetched_at, map.bounds.north, map.bounds.west]);

  const view = useMemo(() => {
    if (!w) return null;
    const { project, metersPerPx } = projector(map.bounds, w, height, zoom, pan);
    let known = '', fresh = '';
    const best = new Map<string, { len: number; a: { x: number; y: number }; b: { x: number; y: number } }>();
    for (const sgm of map.segments) {
      const a = project(sgm.a), b = project(sgm.b);
      const d = 'M' + a.x.toFixed(1) + ' ' + a.y.toFixed(1) + 'L' + b.x.toFixed(1) + ' ' + b.y.toFixed(1);
      if (sgm.discovered) known += d; else fresh += d;
      if (sgm.name) {
        const cur = best.get(sgm.name);
        if (!cur || sgm.length_m > cur.len) best.set(sgm.name, { len: sgm.length_m, a, b });
      }
    }
    const labels = [...best.entries()].sort((x, y) => y[1].len - x[1].len).slice(0, 14).map(([name, v]) => {
      let ang = Math.atan2(v.b.y - v.a.y, v.b.x - v.a.x) * 180 / Math.PI;
      if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      return { name, x: (v.a.x + v.b.x) / 2, y: (v.a.y + v.b.y) / 2, ang };
    }).filter((l) => l.x > 20 && l.x < w - 20 && l.y > 14 && l.y < height - 14);
    const target = metersPerPx * w * 0.25;
    const nice = [...NICE].reverse().find((n) => n <= target) ?? NICE[0]!;
    return { known, fresh, labels, bar: { m: nice, px: nice / metersPerPx }, me: here ? project(here) : null };
  }, [w, map, height, zoom, pan, here]);

  const step = Math.max(40, w * 0.25);
  const nudge = (dx: number, dy: number) => { tap(); setPan((p) => ({ x: p.x + dx, y: p.y + dy })); };
  const discoveredCount = map.segments.filter((x) => x.discovered).length;

  return (
    <View style={{ gap: 8 }}>
      <View onLayout={onLayout} style={{ height, borderWidth: 1, borderColor: C.border, backgroundColor: C.background, overflow: 'hidden' }}
        accessible accessibilityLabel={'Street map with ' + map.segments.length + ' road segments, ' + discoveredCount + ' discovered by you'} testID="street-map">
        {view ? (
          <Svg width={w} height={height}>
            <Path d={view.fresh} stroke={C.mutedForeground} strokeOpacity={0.45} strokeWidth={1.4} strokeLinecap="round" fill="none" />
            <Path d={view.known} stroke={t.primary} strokeWidth={3} strokeLinecap="round" fill="none" />
            {view.labels.map((l) => (
              <G key={l.name} transform={'translate(' + l.x.toFixed(1) + ' ' + l.y.toFixed(1) + ') rotate(' + l.ang.toFixed(1) + ')'}>
                <SvgText x={0} y={-3} fontSize={10} fill={C.foreground} fillOpacity={0.85} stroke={C.background} strokeWidth={3} strokeOpacity={0.9} textAnchor="middle" fontFamily="Inter_500Medium">{l.name}</SvgText>
                <SvgText x={0} y={-3} fontSize={10} fill={C.foreground} fillOpacity={0.85} textAnchor="middle" fontFamily="Inter_500Medium">{l.name}</SvgText>
              </G>
            ))}
            {view.me ? <G><Circle cx={view.me.x} cy={view.me.y} r={9} fill={t.primary} fillOpacity={0.2} /><Circle cx={view.me.x} cy={view.me.y} r={4} fill={t.primary} stroke={C.background} strokeWidth={1.5} /></G> : null}
            {/* compass */}
            <G transform={'translate(' + (w - 26) + ' 30)'}>
              <Circle r={16} fill={C.card} stroke={C.border} />
              <Path d="M0 -11 L5 4 L0 1 L-5 4 Z" fill={t.primary} />
              <SvgText x={0} y={13} fontSize={8} fill={C.foreground} textAnchor="middle" fontFamily="Inter_600SemiBold">N</SvgText>
            </G>
            {/* scale bar */}
            <G transform={'translate(12 ' + (height - 18) + ')'}>
              <Rect x={-4} y={-14} width={view.bar.px + 8} height={22} fill={C.card} fillOpacity={0.8} />
              <Line x1={0} y1={0} x2={view.bar.px} y2={0} stroke={C.foreground} strokeWidth={2} />
              <Line x1={0} y1={-4} x2={0} y2={4} stroke={C.foreground} strokeWidth={2} />
              <Line x1={view.bar.px} y1={-4} x2={view.bar.px} y2={4} stroke={C.foreground} strokeWidth={2} />
              <SvgText x={view.bar.px / 2} y={-4} fontSize={9} fill={C.foreground} textAnchor="middle" fontFamily="Inter_500Medium">{view.bar.m >= 1000 ? view.bar.m / 1000 + ' km' : view.bar.m + ' m'}</SvgText>
            </G>
          </Svg>
        ) : null}
      </View>
      <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }]}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <MapBtn icon="zoom-in" label="Zoom in" onPress={() => { tap(); setZoom((z) => Math.min(6, z * 1.5)); }} />
          <MapBtn icon="zoom-out" label="Zoom out" onPress={() => { tap(); setZoom((z) => Math.max(1, z / 1.5)); }} />
          <MapBtn icon="crosshair" label="Reset view" onPress={() => { tap(); setZoom(1); setPan({ x: 0, y: 0 }); }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <MapBtn icon="arrow-left" label="Look west" onPress={() => nudge(step, 0)} />
          <MapBtn icon="arrow-up" label="Look north" onPress={() => nudge(0, step)} />
          <MapBtn icon="arrow-down" label="Look south" onPress={() => nudge(0, -step)} />
          <MapBtn icon="arrow-right" label="Look east" onPress={() => nudge(-step, 0)} />
        </View>
      </View>
      <View style={[s.row, { gap: 14, flexWrap: 'wrap' }]}>
        <View style={[s.row, { gap: 6 }]}><View style={{ width: 18, height: 3, backgroundColor: t.primary }} /><Text style={s.hint}>Discovered by you</Text></View>
        <View style={[s.row, { gap: 6 }]}><View style={{ width: 18, height: 1.5, backgroundColor: C.mutedForeground }} /><Text style={s.hint}>Not ridden yet</Text></View>
      </View>
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(map.attribution_url || 'https://www.openstreetmap.org/copyright'); }} testID="map-attribution">
        <Text style={s.hint}>Map data: {map.source || 'OpenStreetMap'} · <Text style={{ color: t.primary, textDecorationLine: 'underline' }}>© OpenStreetMap contributors</Text></Text>
      </Pressable>
    </View>
  );
}

function MapBtn({ icon, label, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={'map-' + icon}
      style={({ pressed }) => [{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, backgroundColor: C.card }, pressed && { opacity: 0.7 }]}>
      <Feather name={icon} size={16} color={C.foreground} />
    </Pressable>
  );
}
