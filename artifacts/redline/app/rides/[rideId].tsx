import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { MediaImage } from '@/components/media';
import { RideDiscoveryStatus } from '@/components/discovery';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { PassedRiders, RideComments, RideVisibilityEditor, useCheer } from '@/components/rides';
import { Body, Button, ErrorState, Caps, Chip, Display, EmptyState, LoadingBlock, NeonTrace, Panel, ScreenTop, StatBlock, s, tap, warn } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useRedline, useWrite } from '@/lib/data';
import { useUsage } from '@/lib/usage';
import { duration, fmtNum, isDemo, longDate } from '@/lib/geo';

const C = colors.dark;

export default function RideDetail() {
  const t = useColors();
  const { rideId } = useLocalSearchParams<{ rideId: string }>();
  const st = useRedline();
  const { remove } = useWrite();
  const { setNotice } = useUsage();
  const { toggle, busy } = useCheer();
  const [deleting, setDeleting] = useState(false);
  const ride = st.rides.find((r) => r.id === rideId);
  if (st.isLoading) return <View style={s.screen}><ScreenTop back backLabel="Feed" /><View style={s.content}><LoadingBlock label="Loading ride…" /></View></View>;
  if (st.isError) return <View style={s.screen}><ScreenTop back backLabel="Feed" /><View style={s.content}><ErrorState onRetry={() => st.refetch()} error={st.error} /></View></View>;
  if (!ride) return (
    <View style={s.screen}><ScreenTop back backLabel="Feed" />
      <View style={s.content}><EmptyState icon="slash" title="Ride not found" description="It may have been deleted, or its rider limited who can see it." action={<Button label="Back to the feed" onPress={() => router.navigate('/feed')} />} /></View>
    </View>
  );
  const own = !!st.uid && ride.created_by_id === st.uid;
  const kudos = st.kudosByRide.get(ride.id) ?? [];
  const liked = !!st.uid && kudos.some((k) => k.created_by_id === st.uid);
  const photos = ride.photos ?? [];
  const del = async () => {
    setDeleting(true);
    try { await remove('Ride', ride.id); setNotice('Ride deleted. Allowance updated where applicable. Roads you discovered stay discovered.'); router.navigate('/feed'); } catch { warn(); setDeleting(false); }
  };
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Feed" right={own ? <Button size="sm" variant="danger" icon="trash-2" label="Delete" loading={deleting} onPress={del} testID="delete-ride" /> : undefined} />
      <ScrollView contentContainerStyle={s.content}>
        <Pressable onPress={() => { tap(); router.push({ pathname: '/riders/[riderId]', params: { riderId: ride.created_by_id } }); }}>
          <Caps color={t.primary}>{ride.rider_name ?? 'Rider'} · {longDate(ride.ride_date)}</Caps>
        </Pressable>
        <Display size={38}>{ride.title.toUpperCase()}</Display>
        <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
          <Feather name="map-pin" size={13} color={C.mutedForeground} />
          <Text style={s.hint}>{ride.road_name || 'Unmapped road'}{ride.motorcycle_label ? ' · ' + ride.motorcycle_label : ''}</Text>
          {isDemo(ride) ? <Chip small label="Demo ride" /> : null}
        </View>
        {photos.length > 0 ? (
          <View style={{ gap: 8 }}>
            {photos.length > 2 ? <MediaImage uri={photos[0]} style={{ height: 220 }} contentFit="cover" /> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(photos.length > 2 ? photos.slice(1) : photos).map((p) => <MediaImage key={p} uri={p} style={{ width: photos.length === 1 ? 340 : 220, height: 180 }} contentFit="cover" />)}
            </ScrollView>
          </View>
        ) : null}
        <Panel style={{ gap: 14 }}>
          <NeonTrace points={ride.trace} height={190} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <StatBlock label="Distance" value={fmtNum(ride.distance_mi ?? 0, 1)} unit="MI" accent size={20} />
            <StatBlock label="Time" value={duration(ride.duration_min)} size={20} />
            <StatBlock label="Avg" value={Math.round(ride.avg_speed_mph ?? 0)} unit="MPH" size={20} />
            <StatBlock label="Top" value={Math.round(ride.max_speed_mph ?? 0)} unit="MPH" size={20} />
          </View>
        </Panel>
        <Pressable testID="ride-cheer" disabled={!!busy} onPress={() => toggle(ride)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 56, borderWidth: 1, borderColor: liked ? t.primary : C.border, backgroundColor: liked ? t.primary + '22' : C.card }, pressed && { transform: [{ scale: 0.98 }] }]}>
          <Feather name="zap" size={20} color={liked ? t.primary : C.foreground} />
          <Text style={[s.btnLabel, { color: liked ? t.primary : C.foreground, fontSize: 18 }]}>{kudos.length} cheers</Text>
        </Pressable>
        {ride.notes ? <Panel style={{ gap: 6 }}><Caps>Notes</Caps><Body>{ride.notes}</Body></Panel> : null}
        {own ? <RideDiscoveryStatus rideId={ride.id} /> : null}
        {own ? <RideVisibilityEditor ride={ride} /> : null}
        {own ? <PassedRiders ride={ride} /> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['Type', ride.ride_type], ['Weather', ride.weather], ['Road', ride.road_conditions]] as const).map(([l, v]) => (
            <Panel key={l} style={{ flex: 1, gap: 4, padding: 12 }}><Caps style={{ fontSize: 10 }}>{l}</Caps><Text style={[s.body, { fontSize: 14 }]}>{v || '—'}</Text></Panel>
          ))}
        </View>
        <RideComments rideId={ride.id} />
      </ScrollView>
    </View>
  );
}
