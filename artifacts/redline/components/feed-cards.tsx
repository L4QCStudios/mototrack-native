import { getGetSharedRideEventQueryKey, getGetSharedRideGroupQueryKey, useGetSharedRideEvent, useGetSharedRideGroup } from '@workspace/api-client-react';
import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { RideCardFrame, RideStats, RideTitle } from '@workspace/mototrack-ui/components/native/ride-card';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { RideMap } from '@/components/ride-map';
import { RideCard } from '@/components/rides';
import { EventChip, GroupChip, ridePoints } from '@/components/social';
import { Avatar } from '@/components/ui';
import { MediaImage } from '@/components/media';
import { useRedline } from '@/lib/data';
import { duration, fmtNum, shortDate } from '@/lib/geo';
import type { RedEvent, Ride } from '@/lib/types';

export type FeedItem = { kind: 'solo'; key: string; ride: Ride } | { kind: 'group' | 'event'; key: string; id: string; rides: Ride[] };

/** Collapse rides into one card per event (first) or group, so shared rides never appear twice. */
export function composeFeed(rides: Ride[]): FeedItem[] {
  const out: FeedItem[] = [];
  const idx = new Map<string, FeedItem & { rides: Ride[] }>();
  for (const r of rides) {
    const kind = r.event_id ? 'event' : r.group_id ? 'group' : null;
    const id = r.event_id ?? r.group_id ?? '';
    if (!kind) { out.push({ kind: 'solo', key: 'r' + r.id, ride: r }); continue; }
    const key = kind + id;
    const hit = idx.get(key);
    if (hit) { hit.rides.push(r); continue; }
    const item = { kind, key, id, rides: [r] } as FeedItem & { rides: Ride[] };
    idx.set(key, item); out.push(item);
  }
  return out;
}

function Shared({ kind, title, date, cover, rides, members, distance, minutes, loading, onPress }: {
  kind: 'group' | 'event'; title: string; date?: string; cover?: string | null; rides: Ride[]; members: { name: string; avatar?: string | null; id: string }[];
  distance: number; minutes: number; loading: boolean; onPress: () => void;
}) {
  const routes = rides.map((r) => ridePoints(r)).filter((p) => p.length > 1);
  return (
    <RideCardFrame onPress={onPress} accessibilityLabel={'Open ' + title} testID={kind + '-card'}>
      <View style={s.row}>
        <View style={{ flexDirection: 'row', flex: 1, gap: space['1'] }}>
          {members.slice(0, 5).map((m, i) => <View key={m.id} style={{ marginLeft: i ? -space['2'] : 0 }}><Avatar name={m.name} url={m.avatar ?? undefined} size={M.avatarSmall} /></View>)}
        </View>
        {kind === 'event' ? <EventChip /> : <GroupChip />}
      </View>
      <RideTitle title={title} date={date} />
      {kind === 'group' ? <Text style={s.hint}>Rode with {members.map(m => m.name).slice(0, 3).join(', ')}{members.length > 3 ? ` +${members.length - 3}` : ''}</Text> : null}
      {kind === 'event' && cover ? <MediaImage uri={cover} style={{ height: M.rideRoute }} contentFit="cover" /> : null}
      {loading ? <Skeleton h={M.rideRoute} /> : routes.length ? <RideMap points={[]} routes={routes} lite height={M.rideRoute} /> : null}
      <RideStats stats={[
        { label: 'Combined', value: fmtNum(distance, 1), unit: 'mi' },
        { label: 'Time', value: duration(minutes) },
        { label: 'Riders', value: members.length },
      ]} />
      <Text style={s.hint}>Only routes each rider shares with you are drawn.</Text>
    </RideCardFrame>
  );
}

const sum = (rides: Ride[], k: 'distance_mi' | 'duration_min') => rides.reduce((a, r) => a + (r[k] ?? 0), 0);
const localMembers = (rides: Ride[]) => Array.from(new Map(rides.map((r) => [r.created_by_id, { id: r.created_by_id, name: r.rider_name ?? 'Rider', avatar: r.rider_avatar }])).values());

export function GroupFeedCard({ id, rides }: { id: string; rides: Ride[] }) {
  const st = useRedline();
  const q = useGetSharedRideGroup(id, { query: { enabled: !!st.uid, staleTime: 60000, queryKey: [...getGetSharedRideGroupQueryKey(id), st.uid ?? ''] } });
  // Other riders' groups aren't in SocialState.groups; always fetch per card and never downgrade to solo.
  const g = q.data;
  const rs = g ? (g.rides as unknown as Ride[]) : rides;
  return <Shared kind="group" title={g?.name ?? 'Group ride'} date={shortDate(rides[0].ride_date)} rides={rs}
    members={g ? g.members.map((m) => ({ id: m.user_id, name: m.name, avatar: m.avatar })) : localMembers(rides)}
    distance={g?.distance_mi ?? sum(rides, 'distance_mi')} minutes={g?.duration_min ?? sum(rides, 'duration_min')} loading={q.isLoading && !!st.uid}
    onPress={() => router.push({ pathname: '/groups/[groupId]', params: { groupId: id } })} />;
}

export function EventFeedCard({ id, rides }: { id: string; rides: Ride[] }) {
  const st = useRedline();
  const q = useGetSharedRideEvent(id, { query: { enabled: !!st.uid, staleTime: 60000, queryKey: [...getGetSharedRideEventQueryKey(id), st.uid ?? ''] } });
  if (q.isError && rides.length === 1) return <RideCard ride={rides[0]} />;
  const ev = (q.data?.event as unknown as RedEvent | undefined) ?? st.events.find((e) => e.id === id);
  const rs = q.data ? (q.data.rides as unknown as Ride[]) : rides;
  return <Shared kind="event" title={ev?.title ?? 'Event ride'} date={shortDate(ev?.event_date ?? rides[0].ride_date)} cover={ev?.cover_url} rides={rs}
    members={q.data ? q.data.members.map((m) => ({ id: m.user_id, name: m.name, avatar: m.avatar })) : localMembers(rides)}
    distance={q.data?.distance_mi ?? sum(rides, 'distance_mi')} minutes={q.data?.duration_min ?? sum(rides, 'duration_min')} loading={q.isLoading && !!st.uid}
    onPress={() => router.push({ pathname: '/events/[eventId]', params: { eventId: id } })} />;
}

export function FeedItemCard({ item }: { item: FeedItem }) {
  if (item.kind === 'solo') return <RideCard ride={item.ride} />;
  return item.kind === 'event' ? <EventFeedCard id={item.id} rides={item.rides} /> : <GroupFeedCard id={item.id} rides={item.rides} />;
}
