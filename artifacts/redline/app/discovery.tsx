import { Feather } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { getGetNearbyDiscoveryRoadsQueryKey, useBackfillDiscovery, useGetNearbyDiscoveryRoads, useProcessDiscovery } from '@workspace/api-client-react';
import * as Location from 'expo-location';
import { Redirect, router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AchievementsCard, StreetMap, isDiscoveryKey, useDiscoveryState } from '@/components/discovery';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock, Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, ScreenTop, SignInCTA, content } from '@/components/ui';
import { errKind, errMsg } from '@/lib/data';

type Pt = { lat: number; lng: number };
type LocState = 'checking' | 'granted' | 'denied' | 'blocked' | 'unavailable';
const round = (p: Pt): Pt => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });
const valid = (p: Pt) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 85 && Math.abs(p.lng) <= 180;

const JOB_COPY = { pending: 'Queued', processing: 'Processing', complete: 'Complete', no_route: 'No route' } as const;

// No location requests or discovery queries run while this feature is deferred.
export default function DeferredDiscoveryRoute() { return <Redirect href="/events" />; }

function Discovery() {
  const { isLoaded, userId } = useAuth();
  const qc = useQueryClient();
  const ds = useDiscoveryState();
  const proc = useProcessDiscovery();
  const back = useBackfillDiscovery();

  const [loc, setLoc] = useState<LocState>('checking');
  const [here, setHere] = useState<Pt | null>(null);
  const [center, setCenter] = useState<Pt | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [mLat, setMLat] = useState('');
  const [mLng, setMLng] = useState('');
  const [manualErr, setManualErr] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<'process' | 'backfill' | null>(null);
  const busyRef = useRef(false);

  const locate = async (ask: boolean) => {
    setLoc('checking');
    try {
      let p = await Location.getForegroundPermissionsAsync();
      if (!p.granted && ask && p.canAskAgain) p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) { setLoc(p.canAskAgain ? 'denied' : 'blocked'); return; }
      const pos = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000)),
      ]);
      const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setHere(pt); setCenter(round(pt)); setLoc('granted');
    } catch { setLoc('unavailable'); }
  };
  const locateRef = useRef(locate);
  locateRef.current = locate;
  useEffect(() => { if (isLoaded && userId) void locateRef.current(true); }, [isLoaded, userId]);

  // Fallback to the rider's own last real center when device location isn't available.
  const ownCenter = ds.data?.center ?? null;
  useEffect(() => {
    if (!center && ownCenter && loc !== 'checking' && loc !== 'granted') setCenter(round(ownCenter));
  }, [center, ownCenter, loc]);

  const params = center ?? { lat: 0, lng: 0 };
  const nearby = useGetNearbyDiscoveryRoads(params, { query: {
    queryKey: getGetNearbyDiscoveryRoadsQueryKey(params), enabled: !!center && !!userId,
    staleTime: 5 * 60000, refetchOnWindowFocus: false,
    retry: (n, e) => n < 1 && errKind(e) !== 'server' && (e as { status?: number })?.status !== 503,
  } });

  const move = (dx: number, dy: number) => {
    const b = nearby.data?.bounds;
    if (!center || !b) return;
    tap();
    setCenter(round({ lat: Math.max(-85, Math.min(85, center.lat + dy * (b.north - b.south) * 0.75)), lng: ((center.lng + dx * (b.east - b.west) * 0.75 + 540) % 360) - 180 }));
  };
  const applyManual = () => {
    const p = { lat: Number(mLat), lng: Number(mLng) };
    if (!mLat.trim() || !mLng.trim() || !valid(p)) { setManualErr('Enter a latitude between -85 and 85 and a longitude between -180 and 180.'); return; }
    setManualErr(null); setCenter(round(p)); setManualOpen(false);
  };

  const run = async (kind: 'process' | 'backfill') => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(kind); setActionMsg(null);
    try {
      const r = kind === 'process' ? await proc.mutateAsync({ data: {} }) : await back.mutateAsync();
      setActionMsg({ ok: true, text: r.message }); success();
      await qc.invalidateQueries({ predicate: (x) => isDiscoveryKey(x.queryKey) });
    } catch (e) { setActionMsg({ ok: false, text: errMsg(e, kind === 'process' ? 'Could not continue processing.' : 'Could not queue your ride history.') }); warn(); }
    finally { busyRef.current = false; setBusy(null); }
  };

  if (isLoaded && !userId) {
    return (
      <View style={s.screen}>
        <ScreenTop back backLabel="Back" />
        <View style={[content, { gap: space['4'] }]}>
          <PageHeader eyebrow="Road discovery" title="Your streets, mapped" description="Every new street you ride lights up. Sign in to see what you've discovered." />
          <SignInCTA text="Sign in to map your discovered roads" />
        </View>
      </View>
    );
  }

  const nearbyStatus = (nearby.error as { status?: number } | null)?.status;
  const st = ds.data;
  const jobs = st?.jobs ?? [];

  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Back" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <PageHeader eyebrow="Road discovery" title="Your streets, mapped" description="Each street you ride for the first time lights up and earns points. Familiar loops still count as good rides." />
        <View style={[s.row, { gap: space['2'] }]}>
          <Feather name="alert-octagon" size={M.icon} color={C.warning} />
          <Text style={[s.hint, { flex: 1 }]}>Not for navigation. Only look at this map when you are stopped.</Text>
        </View>

        {ds.isLoading ? <Skeleton h={M.mapHeight} /> : ds.isError ? <ErrorState onRetry={() => { void ds.refetch(); }} error={ds.error} /> : st ? <AchievementsCard summary={st.summary} /> : null}

        {/* Map */}
        <Panel style={{ gap: space['3'] }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Caps style={{ color: C.chalk }}>Streets near {loc === 'granted' && here && center && Math.abs(center.lat - round(here).lat) < 1e-6 && Math.abs(center.lng - round(here).lng) < 1e-6 ? 'you' : 'this area'}</Caps>
            {center ? <Text style={s.hint}>{center.lat.toFixed(3)}, {center.lng.toFixed(3)}</Text> : null}
          </View>

          {loc === 'checking' && !center ? <LoadingBlock label="Finding your location…" /> : null}
          {loc !== 'granted' && loc !== 'checking' ? (
            <View style={{ gap: space['2'] }} testID="location-guidance">
              <Body muted>
                {loc === 'blocked' ? 'Location access is turned off for MotoTrack. Turn it on in Settings to center the map on you.'
                  : loc === 'denied' ? 'Location permission was not granted. Allow it to center the map on you, or pick an area by coordinates.'
                    : "Couldn't get a location fix right now. Try again outdoors, or pick an area by coordinates."}
              </Body>
              <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
                {loc === 'blocked' && Platform.OS !== 'web'
                  ? <Button size="sm" variant="outline" icon="settings" label="Open Settings" onPress={() => { void Linking.openSettings(); }} testID="loc-settings" />
                  : <Button size="sm" variant="outline" icon="navigation" label="Use my location" onPress={() => { void locate(true); }} testID="loc-retry" />}
                {ownCenter && !center ? <Button size="sm" variant="outline" icon="rotate-ccw" label="Last ride area" onPress={() => setCenter(round(ownCenter))} /> : null}
              </View>
            </View>
          ) : null}

          {center && nearby.isLoading ? <Skeleton h={M.mapHeight * 2} /> : null}
          {center && nearby.isError ? (
            nearbyStatus === 503
              ? <View style={{ gap: space['2'] }} testID="map-provider-error"><Message text={errMsg(nearby.error, 'The map data provider is unavailable right now.')} /><Button size="sm" variant="outline" icon="refresh-cw" label="Retry" onPress={() => { void nearby.refetch(); }} /></View>
              : <ErrorState onRetry={() => { void nearby.refetch(); }} error={nearby.error} />
          ) : null}
          {nearby.data ? (
            <>
              {nearby.data.stale || nearby.data.notice ? (
                <View style={[s.row, { gap: space['2'] }]} testID="map-stale">
                  <Feather name="clock" size={M.icon} color={C.warning} />
                  <Text style={[s.hint, { flex: 1 }]}>{nearby.data.notice || 'Showing saved map data while fresh data is unavailable.'}</Text>
                </View>
              ) : null}
              {nearby.data.segments.length === 0
                ? <Body muted>No public roads were found in this area. Try moving the area or entering other coordinates.</Body>
                : <StreetMap map={nearby.data} here={here} />}
              <Caps>Move area</Caps>
              <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
                {([['arrow-up', 'North', 0, 1], ['arrow-down', 'South', 0, -1], ['arrow-left', 'West', -1, 0], ['arrow-right', 'East', 1, 0]] as const).map(([ic, l, dx, dy]) => (
                  <Button key={l} size="sm" variant="outline" icon={ic} label={l} onPress={() => move(dx, dy)} testID={'area-' + l.toLowerCase()} />
                ))}
                {here ? <Button size="sm" variant="outline" icon="crosshair" label="Recenter" onPress={() => { tap(); setCenter(round(here)); }} testID="area-recenter" /> : null}
              </View>
            </>
          ) : null}

          <Pressable onPress={() => setManualOpen((v) => !v)} testID="manual-toggle" accessibilityRole="button" accessibilityState={{ expanded: manualOpen }} style={[s.row, { gap: space['2'], minHeight: M.touch }]}>
            <Feather name={manualOpen ? 'chevron-up' : 'chevron-down'} size={M.icon} color={C.orange} />
            <Caps>Pick an area by coordinates</Caps>
          </Pressable>
          {manualOpen ? (
            <View style={{ gap: space['3'] }}>
              <View style={{ flexDirection: 'row', gap: space['3'] }}>
                <View style={{ flex: 1 }}><Field label="Latitude" value={mLat} onChangeText={setMLat} keyboardType="numbers-and-punctuation" placeholder="e.g. 45.523" testID="manual-lat" /></View>
                <View style={{ flex: 1 }}><Field label="Longitude" value={mLng} onChangeText={setMLng} keyboardType="numbers-and-punctuation" placeholder="e.g. -122.676" testID="manual-lng" /></View>
              </View>
              <Message text={manualErr} />
              <Button label="Show this area" icon="map" variant="outline" onPress={applyManual} testID="manual-apply" />
            </View>
          ) : null}
        </Panel>

        {/* Queue */}
        {st ? (
          <Panel style={{ gap: space['3'] }} testID="discovery-queue">
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Caps style={{ color: C.chalk }}>Ride processing</Caps>
              {st.pending_count > 0 ? <Caps color={C.warning}>{st.pending_count} pending</Caps> : <Caps>Up to date</Caps>}
            </View>
            <Text style={s.hint}>New rides are matched to roads automatically after you save. Discovered roads stay yours even if you later delete a ride.</Text>
            {jobs.length === 0 ? <Body muted>No rides processed yet.</Body> : jobs.slice(0, 12).map((j) => (
              <Pressable key={j.ride_id} testID={'job-' + j.ride_id} onPress={() => router.push({ pathname: '/rides/[rideId]', params: { rideId: j.ride_id } })} accessibilityRole="button" style={[s.row, { gap: space['3'], paddingVertical: space['1'], minHeight: M.touch }]}>
                <View style={{ width: space['2'], height: space['2'], backgroundColor: j.status === 'complete' ? C.orange : j.status === 'no_route' ? C.muted : C.warning }} />
                <View style={{ flex: 1 }}>
                  <Text style={s.body} numberOfLines={1}>{j.message}</Text>
                  {j.status === 'complete' && j.new_meters > 0 ? <Text style={s.hint}>+{(j.new_meters / 1609.344).toFixed(2)} unique mi</Text> : null}
                </View>
                <View testID={'job-status-' + j.status}><Caps>{JOB_COPY[j.status]}</Caps></View>
              </Pressable>
            ))}
            <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
              {st.pending_count > 0 ? <Button size="sm" icon="refresh-cw" label="Continue processing" loading={busy === 'process'} disabled={!!busy} onPress={() => { void run('process'); }} testID="discovery-process" /> : null}
              {st.backfill_count > 0 ? <Button size="sm" variant="outline" icon="clock" label={'Add ' + st.backfill_count + ' past rides'} loading={busy === 'backfill'} disabled={!!busy} onPress={() => { void run('backfill'); }} testID="discovery-backfill" /> : null}
            </View>
            {actionMsg ? <Message tone={actionMsg.ok ? 'ok' : 'error'} text={actionMsg.text} /> : null}
          </Panel>
        ) : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
