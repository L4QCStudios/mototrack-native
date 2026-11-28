import { Feather } from '@expo/vector-icons';
import { getGetRedlineConditionsQueryKey, useGetRedlineConditions } from '@workspace/api-client-react';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { FriendQrCard } from '@/components/crew';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { tap } from '@workspace/mototrack-ui/components/native/haptics';
import { SectionTitle } from '@workspace/mototrack-ui/components/native/layout';
import { PulseDot, Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { RoutePreview } from '@workspace/mototrack-ui/components/native/route-preview';
import { TelemetryDial } from '@workspace/mototrack-ui/components/native/telemetry-chart';
import { C, M, T, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading, Mono, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, SignInCTA, ScreenTop, content } from '@/components/ui';
import { AdBanner } from '@/components/usage';
import { useRedline } from '@/lib/data';
import { useStartRide } from '@/lib/usage';
import { daysAgoISO, fmtNum, isDemo, shortDate } from '@/lib/geo';
import { formatRideTime, formatSpeed } from '@/lib/ride-metrics';

const DENVER = { lat: 39.7392, lng: -104.9903 };

function useCoords() {
  const [coords, setCoords] = useState<{ lat: number; lng: number; fallback: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [canAsk, setCanAsk] = useState(true);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = attempt ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
        if (alive) setCanAsk(p.canAskAgain);
        if (!p.granted) throw new Error('denied');
        const pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
        ]);
        if (alive) setCoords({ lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100, fallback: false });
      } catch {
        if (alive) setCoords({ ...DENVER, fallback: true });
      }
    })();
    return () => { alive = false; };
  }, [attempt]);
  return { coords, canAsk, locate: () => { setCoords(null); setAttempt(n => n + 1); } };
}

function Conditions({ region }: { region?: string }) {
  const { coords, canAsk, locate } = useCoords();
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const params = { lat: coords?.lat ?? DENVER.lat, lng: coords?.lng ?? DENVER.lng };
  const q = useGetRedlineConditions(params, { query: { enabled: !!coords, queryKey: getGetRedlineConditionsQueryKey(params) } });
  const d = q.data;
  const grip = q.isError ? '—' : d?.grip ?? '…';
  const gripCol = grip.startsWith('High') ? C.success : grip.startsWith('Low') ? C.danger : grip.startsWith('Reduced') ? C.warning : C.muted;
  return (
    <Panel style={{ gap: space['3'] }}>
      <Message text={settingsError} />
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.chalk }}>Ride conditions</Caps>
        <Text style={s.hint}>{coords?.fallback ? 'Denver, CO' : coords ? region || 'Your location' : 'Locating…'}</Text>
      </View>
      {!coords || q.isLoading ? <Skeleton h={M.emptyMark} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space['4'] }}>
          <View>
            <Text><Mono size={T['stat-medium']}>{q.isError || !d ? '--' : d.tempF}</Mono><Text style={s.unit}> °F</Text></Text>
            <Caps>{q.isError || !d ? 'Weather unavailable' : d.sky}</Caps>
          </View>
          <View style={{ flex: 1, gap: space['2'] }}>
            <View style={[s.row, { gap: space['2'] }]}><Feather name="wind" size={M.icon} color={C.muted} /><Text style={s.hint}>{d ? d.windMph + ' mph wind' : '—'}</Text></View>
            <View style={{ borderWidth: M.border, borderColor: C.border, borderRadius: radii.control, paddingHorizontal: space['3'], paddingVertical: space['2'] }}>
              <Caps>Grip</Caps>
              <Text style={[s.label, { color: gripCol }]}>{grip}</Text>
            </View>
          </View>
        </View>
      )}
      {coords?.fallback ? <>
        <Text style={s.hint}>Showing Denver, not your location. Local conditions are optional.</Text>
        {canAsk ? <Button size="sm" variant="ghost" label="Use my location" icon="map-pin" onPress={locate} testID="conditions-location" />
          : Platform.OS !== 'web' ? <Button size="sm" variant="ghost" label="Open location settings" icon="settings" onPress={() => {
            setSettingsError(null); void Linking.openSettings().catch(() => setSettingsError('Open your phone settings and allow location for MotoTrack.'));
          }} />
          : <Text style={s.hint}>Allow location in your browser settings for local conditions.</Text>}
      </> : null}
    </Panel>
  );
}

export default function Home() {
  const startRide = useStartRide();
  const st = useRedline();
  const signedIn = !!st.uid;
  const source = signedIn ? st.myRides : st.rides;
  const last = source[0];
  const week = daysAgoISO(6);
  const weekMiles = st.myRides.filter((r) => (r.ride_date || '') >= week).reduce((a, r) => a + (r.distance_mi ?? 0), 0);
  const bike = st.myBikes.find((b) => b.is_primary) ?? st.myBikes[0];
  const bikeMiles = bike ? st.myRides.filter((r) => r.motorcycle_id === bike.id).reduce((a, r) => a + (r.distance_mi ?? 0), 0) : 0;
  const recent = source.slice(0, 2);

  return (
    <View style={s.screen}>
      <ScreenTop brand right={<TopActions />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={content} refreshControl={<RefreshControl tintColor={C.orange} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}>
        <View style={{ gap: space['2'], marginBottom: space['1'] }}>
          <View style={[s.row, { gap: space['2'] }]}>
            <PulseDot />
            <Caps>Rider status · {st.me?.display_name ?? (signedIn ? 'online' : 'guest')}</Caps>
          </View>
          <Heading level={1}>Ready to ride</Heading>
          <Body muted>Log the miles, hunt the twisties, and cheer on your crew. Every ride counts, whatever the pace.</Body>
        </View>

        {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : null}

        <View style={{ flexDirection: 'row', gap: space['3'] }}>
          <Panel style={{ flex: 1 }} onPress={() => router.push('/stats')}>
            <StatBlock label="Last 7 days" value={fmtNum(weekMiles, 1)} unit="mi" accent size={M.rideStat} />
          </Panel>
          <Panel style={{ flex: 1 }} onPress={() => router.push('/friends')}>
            <StatBlock label="Crew" value={st.crewIds.length} unit="riders" size={M.rideStat} />
          </Panel>
        </View>

        {st.isLoading ? <Skeleton h={M.mapHeight * 2} /> : (
          <Panel glow style={{ gap: space['4'] }} testID="record-stage">
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Caps>{signedIn ? 'Your last ride' : 'Latest public ride'}</Caps>
              {last && isDemo(last) ? <Chip small label="Demo" /> : null}
            </View>
            <View style={{ alignItems: 'center' }}><TelemetryDial speed={0} /></View>
            <RoutePreview points={last?.trace} height={M.rideRoute} />
            {last ? <Text style={s.hint} numberOfLines={1}>{signedIn ? 'Last ride' : (last.rider_name ?? 'Rider')} · {last.title} · {shortDate(last.ride_date)}</Text>
              : <Text style={s.hint}>{signedIn ? 'Your first trace will draw here.' : 'No public rides yet.'}</Text>}
            <View style={{ flexDirection: 'row', gap: space['2'] }}>
              <StatBlock label="Distance" value={fmtNum(last?.distance_mi ?? 0, 1)} unit="mi" accent size={M.rideStat} />
              <StatBlock label="Time" value={formatRideTime(last?.duration_min)} size={M.rideStat} />
            </View>
            <View style={{ flexDirection: 'row', gap: space['2'] }}>
              <StatBlock label="Avg" value={formatSpeed(last?.avg_speed_mph)} unit="mph" size={M.rideStat} />
              <StatBlock label="Max" value={formatSpeed(last?.max_speed_mph)} unit="mph" size={M.rideStat} />
            </View>
            <Button label={signedIn ? 'Start ride' : 'Sign in to log your rides'} icon={signedIn ? 'play' : 'log-in'} size="lg" loading={startRide.checking} disabled={startRide.checking} onPress={() => { if (signedIn) void startRide.start(); else router.navigate('/login'); }} testID="start-ride" />
            {startRide.error ? <View style={{ gap: space['2'] }}><Message text={startRide.error} /><Button label="Retry" icon="refresh-cw" variant="outline" size="sm" onPress={() => { void startRide.start(); }} testID="start-retry" /></View> : null}
          </Panel>
        )}

        {!signedIn && !st.isLoading ? <SignInCTA /> : null}

        <View>
          <SectionTitle title={signedIn ? 'Recent rides' : 'Recent public rides'} action="View all" onAction={() => router.navigate('/feed')} />
          <Panel padded={false}>
            {recent.length === 0 ? <View style={{ padding: space['4'] }}><Body muted>Start a ride and it lands here</Body></View> : recent.map((r, i) => (
              <Pressable key={r.id} onPress={() => { tap(); router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } }); }}
                accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space['3'], padding: space['4'], minHeight: M.touch }, i > 0 && { borderTopWidth: M.border, borderTopColor: C.border }, pressed && { opacity: 0.7 }]}>
                <View style={{ width: M.touch + space['2'] }}><RoutePreview points={r.trace} height={M.touch} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.label} numberOfLines={1}>{r.title}</Text>
                  <Text style={s.hint} numberOfLines={1}>{shortDate(r.ride_date)} · {r.road_name || r.ride_type || 'Ride'}{isDemo(r) ? ' · demo' : ''}</Text>
                </View>
                <Text><Mono size={T.h3.size} accent>{fmtNum(r.distance_mi ?? 0, 1)}</Mono><Text style={s.unit}> mi</Text></Text>
                <Feather name="chevron-right" size={M.icon} color={C.muted} />
              </Pressable>
            ))}
          </Panel>
        </View>

        {st.me ? (
          <View>
            <FriendQrCard rider={st.me} compact />
            <Button label="Add riders" icon="user-plus" variant="outline" onPress={() => router.push('/friends')} style={{ marginTop: space['3'] }} />
          </View>
        ) : null}

        <Conditions region={st.me?.region} />

        <View>
          <SectionTitle title="Garage spotlight" action="Garage" onAction={() => router.navigate('/garage')} />
          <Panel onPress={() => router.navigate('/garage')} style={{ flexDirection: 'row', gap: space['4'], alignItems: 'center' }}>
            {bike ? (
              <>
                {bike.photo_url ? <MediaImage uri={bike.photo_url} style={{ width: M.emptyMark, height: M.emptyMark, borderRadius: radii.control }} contentFit="cover" />
                  : <View style={{ width: M.emptyMark, height: M.emptyMark, borderRadius: radii.control, backgroundColor: C.border, alignItems: 'center', justifyContent: 'center' }}><Feather name="tool" size={M.icon} color={C.muted} /></View>}
                <View style={{ flex: 1, gap: space['1'] }}>
                  <Caps>{bike.is_primary ? 'Primary bike' : 'In the garage'}</Caps>
                  <Heading level={3}>{bike.nickname}</Heading>
                  <Text style={s.hint}>{[bike.year, bike.make, bike.model].filter(Boolean).join(' ')}</Text>
                  <Text><Mono size={T.h3.size}>{fmtNum(bikeMiles, 1)}</Mono><Text style={s.unit}> mi logged</Text></Text>
                </View>
              </>
            ) : (
              <>
                <View style={{ width: M.emptyMark, height: M.emptyMark, borderWidth: M.border, borderStyle: 'dashed', borderColor: C.orange, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center' }}><Feather name="plus" size={M.icon} color={C.orange} /></View>
                <View style={{ flex: 1 }}>
                  <Heading level={3}>Add your first motorcycle</Heading>
                  <Text style={s.hint}>Service reminders start counting from your first ride.</Text>
                </View>
              </>
            )}
          </Panel>
        </View>

        <View style={{ flexDirection: 'row', gap: space['3'] }}>
          {([['calendar', 'Events', '/events'], ['bar-chart-2', 'Stats', '/stats'], ['users', 'Crew', '/friends']] as const).map(([ic, l, h]) => (
            <Panel key={l} style={{ flex: 1, alignItems: 'center', gap: space['2'], paddingVertical: space['4'] }} onPress={() => router.push(h)}>
              <Feather name={ic} size={M.icon} color={C.orange} />
              <Caps style={{ color: C.chalk }}>{l}</Caps>
            </Panel>
          ))}
        </View>
        <AdBanner />
      </ScrollView>
    </View>
  );
}
