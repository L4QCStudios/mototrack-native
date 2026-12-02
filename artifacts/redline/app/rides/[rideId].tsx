import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { RideReviewHold } from '@/components/content-review';
import { PassedRiders, RideComments, RideVisibilityEditor, useCheer } from '@/components/rides';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { RoutePreview } from '@workspace/mototrack-ui/components/native/route-preview';
import { RideMap } from '@/components/ride-map';
import { RideExportSheet } from '@/components/RideExportSheet';
import { RideSharePreview } from '@/components/RideSharePreview';
import { EventChip, GroupChip, ridePoints } from '@/components/social';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, ScreenTop, content } from '@/components/ui';
import { useGetRedlineEntity } from '@workspace/api-client-react';
import { useRedline, useWrite, viewerEntityKey } from '@/lib/data';
import type { Ride } from '@/lib/types';
import { useUsage } from '@/lib/usage';
import { fmtNum, isDemo, longDate } from '@/lib/geo';
import { formatRideTime, formatSpeed } from '@/lib/ride-metrics';
import { rideReadDenied, retryRideRead } from '@/lib/ride-read';
import { peakConfidence, peakConfidenceMessage } from '@/lib/recording/peak-confidence';


export default function RideDetail() {
  const { rideId } = useLocalSearchParams<{ rideId: string }>();
  const st = useRedline();
  const { remove } = useWrite();
  const { setNotice } = useUsage();
  const { toggle, busy } = useCheer();
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState<'ride' | 'passed'>('ride');
  const [exportOpen, setExportOpen] = useState(false);
  // Full individual response (owner raw route / others' full sanitized line); bootstrap is a bounded overview.
  const full = useGetRedlineEntity('Ride', rideId ?? '', { query: { enabled: !!rideId && !st.isLoading, retry: retryRideRead, queryKey: viewerEntityKey('Ride', rideId ?? '', st.uid) } });
  const ride = rideReadDenied(full.error) ? undefined : (full.data as unknown as Ride | undefined) ?? st.rides.find((r) => r.id === rideId);
  if (st.isLoading || (full.isLoading && !ride)) return <View style={s.screen}><ScreenTop back backLabel="Feed" /><View style={content}><LoadingBlock label="Loading ride…" /></View></View>;
  if (st.isError) return <View style={s.screen}><ScreenTop back backLabel="Feed" /><View style={content}><ErrorState onRetry={() => st.refetch()} error={st.error} /></View></View>;
  if (!ride) return (
    <View style={s.screen}><ScreenTop back backLabel="Feed" />
      <View style={content}><EmptyState icon="slash" title="Ride not found" description="It may have been deleted, or its rider limited who can see it." action={<Button label="Back to the feed" onPress={() => router.navigate('/feed')} />} /></View>
    </View>
  );
  const own = !!st.uid && ride.created_by_id === st.uid;
  const peakNotice = peakConfidenceMessage(peakConfidence(ride.max_speed_mph, ride.route_points));
  const kudos = st.kudosByRide.get(ride.id) ?? [];
  const liked = !!st.uid && kudos.some((k) => k.created_by_id === st.uid);
  const photos = ride.photos ?? [];
  const del = async () => {
    setDeleting(true);
    try { await remove('Ride', ride.id); setNotice('Ride deleted. Allowance updated where applicable.'); router.navigate('/feed'); } catch { warn(); setDeleting(false); }
  };
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Feed" right={own ? <Button size="sm" variant="danger" icon="trash-2" label="Delete" loading={deleting} onPress={del} testID="delete-ride" /> : undefined} />
      <ScrollView contentContainerStyle={content}>
        {own ? (
          <View style={{ flexDirection: 'row', gap: space['2'] }}>
            <Chip label="Ride" active={tab === 'ride'} onPress={() => setTab('ride')} testID="tab-ride" />
            <Chip label="Riders you passed" active={tab === 'passed'} onPress={() => setTab('passed')} testID="tab-passed" />
          </View>
        ) : null}
        {own && tab === 'passed' ? <PassedRiders ride={ride} /> : <>
        <Pressable accessibilityRole="link" onPress={() => { tap(); router.push({ pathname: '/riders/[riderId]', params: { riderId: ride.created_by_id } }); }} style={{ minHeight: M.touch, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Caps>{ride.rider_name ?? 'Rider'} · {longDate(ride.ride_date)}</Caps>
        </Pressable>
        <Heading level={1}>{ride.title}</Heading>
        <View style={[s.row, { gap: space['2'], flexWrap: 'wrap' }]}>
          <Feather name="map-pin" size={M.icon} color={C.muted} />
          <Text style={s.hint}>{ride.road_name || ride.ride_type || 'Ride'}{ride.motorcycle_label ? ' · ' + ride.motorcycle_label : ''}</Text>
          {isDemo(ride) ? <Chip small label="Demo ride" /> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
          {ride.event_id ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/events/[eventId]', params: { eventId: ride.event_id! } })} style={{ minHeight: M.touch, justifyContent: 'center' }}><EventChip /></Pressable> : null}
          {ride.group_id ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/groups/[groupId]', params: { groupId: ride.group_id! } })} style={{ minHeight: M.touch, justifyContent: 'center' }}><GroupChip /></Pressable> : null}
        </View>
        {photos.length > 0 ? (
          <View style={{ gap: space['2'] }}>
            {photos.length > 2 ? <MediaImage uri={photos[0]} style={{ height: M.mapHeight }} contentFit="cover" /> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space['2'] }}>
              {(photos.length > 2 ? photos.slice(1) : photos).map((p) => <MediaImage key={p} uri={p} style={{ width: photos.length === 1 ? 340 : 220, height: M.mapHeight }} contentFit="cover" />)}
            </ScrollView>
          </View>
        ) : null}
        <Panel style={{ gap: space['4'] }}>
          {ridePoints(ride, own ? 'full' : 'simplified').length > 1 ? <RideMap points={ridePoints(ride, own ? 'full' : 'simplified')} /> : <RoutePreview points={ride.trace} />}
          <View style={{ flexDirection: 'row', gap: space['2'] }}>
            <StatBlock label="Distance" value={fmtNum(ride.distance_mi ?? 0, 1)} unit="mi" accent size={M.rideStat} />
            <StatBlock label={own ? 'Time' : 'Time (approx.)'} value={formatRideTime(ride.duration_min, !own)} size={M.rideStat} />
          </View>
          <View style={{ flexDirection: 'row', gap: space['2'] }}>
            <StatBlock label="Avg" value={formatSpeed(ride.avg_speed_mph)} unit="mph" size={M.rideStat} />
            <StatBlock label="Top" value={formatSpeed(ride.max_speed_mph)} unit="mph" size={M.rideStat} />
          </View>
          <Text style={s.hint}>Time includes stops and excludes manual pauses. Average speed uses this recording time.</Text>
          {!own ? <Body muted>Shared statistics are rounded for privacy. Your own ride keeps its full recorded precision.</Body> : null}
          {ride.max_speed_mph == null ? <Body muted>Top speed unavailable: no GPS speed reading was saved.</Body> : null}
          {peakNotice ? <View testID="peak-speed-confidence"><Body muted>{peakNotice}</Body></View> : null}
        </Panel>
        <Button testID="ride-cheer" label={kudos.length + ' cheers'} icon="zap" variant={liked ? 'primary' : 'neutral'} disabled={!!busy} onPress={() => toggle(ride)} />
        {ride.notes ? <Panel style={{ gap: space['2'] }}><Caps>Notes</Caps><Body>{ride.notes}</Body></Panel> : null}
        {own ? <Button testID="export-overlay" variant="outline" icon="image" label="Share ride" onPress={() => { tap(); setExportOpen(true); }} /> : null}
        {own ? <RideReviewHold reviewId={((r: { community_review_id?: unknown }) => typeof r.community_review_id === 'string' ? r.community_review_id : null)(ride as { community_review_id?: unknown })} /> : null}
        {own && st.uid ? <RideSharePreview key={st.uid + ':' + ride.id} ownerId={st.uid} rideId={ride.id} initialAudience={ride.visibility ?? 'crew'} /> : null}
        {own ? <RideVisibilityEditor key={st.uid + ':' + ride.id} ride={ride} onRefresh={async () => {
          const result = await full.refetch();
          if (result.isError || !result.data) throw result.error;
          return result.data;
        }} /> : null}
        <View style={{ flexDirection: 'row', gap: space['2'] }}>
          {([['Type', ride.ride_type], ['Weather', ride.weather], ['Road', ride.road_conditions]] as const).map(([l, v]) => (
            <Panel key={l} style={{ flex: 1, gap: space['1'], padding: space['3'] }}><Caps>{l}</Caps><Text style={[s.body, { fontSize: T.label.size }]}>{v || '—'}</Text></Panel>
          ))}
        </View>
        <RideComments rideId={ride.id} />
        </>}
      </ScrollView>
      {own && st.uid ? <RideExportSheet key={st.uid + ':' + ride.id} open={exportOpen} onClose={() => setExportOpen(false)} rideId={ride.id} /> : null}
    </View>
  );
}
