import { Feather } from '@expo/vector-icons';
import { getGetRedlineConditionsQueryKey, useGetRedlineConditions } from '@workspace/api-client-react';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { FriendQrCard } from '@/components/crew';
import {
  Body, Button, Caps, Chip, Display, ErrorState, Message, Mono, Panel, PulseDot, SectionTitle, SignInCTA, Skeleton, StatBlock,
  NeonTrace, ScreenTop, TelemetryDial, s, tap,
} from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { AdBanner } from '@/components/usage';
import { useRedline } from '@/lib/data';
import { useStartRide } from '@/lib/usage';
import { daysAgoISO, duration, fmtNum, isDemo, shortDate } from '@/lib/geo';

const C = colors.dark;
const DENVER = { lat: 39.7392, lng: -104.9903 };

function useCoords() {
  const [coords, setCoords] = useState<{ lat: number; lng: number; fallback: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await Location.requestForegroundPermissionsAsync();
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
  }, []);
  return coords;
}

function Conditions({ region }: { region?: string }) {
  const t = useColors();
  const coords = useCoords();
  const params = { lat: coords?.lat ?? DENVER.lat, lng: coords?.lng ?? DENVER.lng };
  const q = useGetRedlineConditions(params, { query: { enabled: !!coords, queryKey: getGetRedlineConditionsQueryKey(params) } });
  const d = q.data;
  const grip = q.isError ? '—' : d?.grip ?? '…';
  const gripCol = grip.startsWith('High') ? t.primary : grip.startsWith('Low') ? C.destructive : grip.startsWith('Reduced') ? C.warning : C.mutedForeground;
  return (
    <Panel style={{ gap: 12 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.foreground }}>Ride conditions</Caps>
        <Text style={s.hint}>{coords?.fallback ? 'Denver, CO' : coords ? region || 'Your location' : 'Locating…'}</Text>
      </View>
      {!coords || q.isLoading ? <Skeleton h={64} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16 }}>
          <View>
            <Mono size={44}>{q.isError || !d ? '--' : d.tempF}°</Mono>
            <Caps>{q.isError || !d ? 'Weather unavailable' : d.sky}</Caps>
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[s.row, { gap: 6 }]}><Feather name="wind" size={13} color={C.mutedForeground} /><Text style={s.hint}>{d ? d.windMph + ' mph wind' : '—'}</Text></View>
            <View style={{ borderWidth: 1, borderColor: gripCol + '66', backgroundColor: gripCol + '14', paddingHorizontal: 8, paddingVertical: 6 }}>
              <Caps style={{ fontSize: 9 }}>Grip</Caps>
              <Text style={[s.caps, { color: gripCol, fontSize: 13 }]}>{grip}</Text>
            </View>
          </View>
        </View>
      )}
      {coords?.fallback ? <Text style={s.hint}>Location is off, so this shows Denver. Allow location for local grip.</Text> : null}
    </Panel>
  );
}

export default function Home() {
  const t = useColors();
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
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.content} refreshControl={<RefreshControl tintColor={t.primary} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}>
        <View style={{ gap: 8, marginBottom: 4 }}>
          <View style={[s.row, { gap: 8 }]}>
            <PulseDot />
            <Caps>Rider status · {st.me?.display_name ?? (signedIn ? 'online' : 'guest')}</Caps>
          </View>
          <Display size={48}>READY TO RIDE</Display>
          <Body muted>Log the miles, hunt the twisties, and cheer on your crew. Every ride counts, whatever the pace.</Body>
        </View>

        {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : null}

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Panel style={{ flex: 1 }} onPress={() => router.push('/stats')}>
            <StatBlock label="Last 7 days" value={fmtNum(weekMiles, 1)} unit="MI" accent size={26} />
          </Panel>
          <Panel style={{ flex: 1 }} onPress={() => router.push('/friends')}>
            <StatBlock label="Crew" value={st.crewIds.length} unit="RIDERS" size={26} />
          </Panel>
        </View>

        {st.isLoading ? <Skeleton h={420} /> : (
          <Panel glow style={{ gap: 14 }} testID="record-stage">
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Caps color={t.primary}>{signedIn ? 'Instrument cluster' : 'Explore · latest public ride'}</Caps>
              {last && isDemo(last) ? <Chip small label="Demo" /> : null}
            </View>
            <View style={{ alignItems: 'center' }}><TelemetryDial speed={0} size={230} /></View>
            <NeonTrace points={last?.trace} height={120} />
            {last ? <Text style={s.hint} numberOfLines={1}>{signedIn ? 'Last ride' : (last.rider_name ?? 'Rider')} · {last.title} · {shortDate(last.ride_date)}</Text>
              : <Text style={s.hint}>{signedIn ? 'Your first trace will draw here.' : 'No public rides yet.'}</Text>}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <StatBlock label="Distance" value={fmtNum(last?.distance_mi ?? 0, 1)} unit="MI" accent size={18} />
              <StatBlock label="Moving" value={duration(last?.duration_min)} size={18} />
              <StatBlock label="Avg" value={Math.round(last?.avg_speed_mph ?? 0)} unit="MPH" size={18} />
              <StatBlock label="Max" value={Math.round(last?.max_speed_mph ?? 0)} unit="MPH" size={18} />
            </View>
            <Button label={signedIn ? 'Start ride' : 'Sign in to log your rides'} icon={signedIn ? 'play' : 'log-in'} size="lg" loading={startRide.checking} disabled={startRide.checking} onPress={() => { if (signedIn) void startRide.start(); else router.navigate('/login'); }} testID="start-ride" />
            {startRide.error ? <View style={{ gap: 8 }}><Message text={startRide.error} /><Button label="Retry" icon="refresh-cw" variant="outline" size="sm" onPress={() => { void startRide.start(); }} testID="start-retry" /></View> : null}
          </Panel>
        )}

        {!signedIn && !st.isLoading ? <SignInCTA /> : null}

        <View>
          <SectionTitle title={signedIn ? 'Recent rides' : 'Recent public rides'} action="View all" onAction={() => router.navigate('/feed')} />
          <Panel padded={false}>
            {recent.length === 0 ? <View style={{ padding: 16 }}><Body muted>Start a ride and it lands here</Body></View> : recent.map((r, i) => (
              <Pressable key={r.id} onPress={() => { tap(); router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } }); }}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }, pressed && { opacity: 0.7 }]}>
                <View style={{ width: 54 }}><NeonTrace points={r.trace} height={40} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.body, { fontFamily: 'Inter_600SemiBold' }]} numberOfLines={1}>{r.title}</Text>
                  <Text style={s.hint} numberOfLines={1}>{shortDate(r.ride_date)} · {r.road_name || 'Unmapped road'}{isDemo(r) ? ' · demo' : ''}</Text>
                </View>
                <Mono size={16} accent>{fmtNum(r.distance_mi ?? 0, 1)}</Mono>
                <Feather name="chevron-right" size={16} color={C.mutedForeground} />
              </Pressable>
            ))}
          </Panel>
        </View>

        {st.me ? (
          <View>
            <FriendQrCard rider={st.me} compact />
            <Button label="Add riders" icon="user-plus" variant="outline" onPress={() => router.push('/friends')} style={{ marginTop: 10 }} />
          </View>
        ) : null}

        <Conditions region={st.me?.region} />

        <View>
          <SectionTitle title="Garage spotlight" action="Garage" onAction={() => router.navigate('/garage')} />
          <Panel onPress={() => router.navigate('/garage')} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            {bike ? (
              <>
                {bike.photo_url ? <MediaImage uri={bike.photo_url} style={{ width: 84, height: 84, borderRadius: 2 }} contentFit="cover" />
                  : <View style={{ width: 84, height: 84, backgroundColor: C.secondary, alignItems: 'center', justifyContent: 'center' }}><Feather name="tool" size={24} color={t.primary} /></View>}
                <View style={{ flex: 1, gap: 2 }}>
                  <Caps color={t.primary}>{bike.is_primary ? 'Primary bike' : 'In the garage'}</Caps>
                  <Display size={22}>{bike.nickname}</Display>
                  <Text style={s.hint}>{[bike.year, bike.make, bike.model].filter(Boolean).join(' ')}</Text>
                  <Mono size={14}>{fmtNum(bikeMiles, 1)} MI LOGGED</Mono>
                </View>
              </>
            ) : (
              <>
                <View style={{ width: 56, height: 56, borderWidth: 1, borderStyle: 'dashed', borderColor: t.primary, alignItems: 'center', justifyContent: 'center' }}><Feather name="plus" size={22} color={t.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Display size={20}>Add your first motorcycle</Display>
                  <Text style={s.hint}>Service reminders start counting from your first ride.</Text>
                </View>
              </>
            )}
          </Panel>
        </View>

        <Panel onPress={() => router.push('/discovery')} testID="home-discovery" style={[s.row, { gap: 10 }]}>
          <Feather name="map" size={16} color={t.primary} />
          <View style={{ flex: 1 }}><Caps style={{ color: C.foreground }}>Road discovery</Caps><Text style={s.hint}>Light up new streets in your neighborhood.</Text></View>
          <Feather name="chevron-right" size={16} color={C.mutedForeground} />
        </Panel>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {([['calendar', 'Events', '/events'], ['bar-chart-2', 'Stats', '/stats'], ['users', 'Crew', '/friends']] as const).map(([ic, l, h]) => (
            <Panel key={l} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14 }} onPress={() => router.push(h)}>
              <Feather name={ic} size={18} color={t.primary} />
              <Caps style={{ color: C.foreground }}>{l}</Caps>
            </Panel>
          ))}
        </View>
        <AdBanner />
      </ScrollView>
    </View>
  );
}
