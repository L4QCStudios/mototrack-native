import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { EventForm } from '@/components/forms';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, T, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, ScreenTop, content } from '@/components/ui';
import { MediaImage } from '@/components/media';
import { EventChip } from '@/components/social';
import { useRedline, useWrite } from '@/lib/data';
import { eventDate, isDemo } from '@/lib/geo';
import type { RedEvent } from '@/lib/types';


export default function Events() {
  const st = useRedline();
  const { create, remove } = useWrite();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const events = st.events.slice(0, 50);
  const toggle = async (e: RedEvent) => {
    if (!st.uid) { router.push('/login'); return; }
    const mine = st.rsvps.find((r) => r.event_id === e.id && r.created_by_id === st.uid);
    setBusy(e.id);
    try {
      if (mine) { tap(); await remove('EventRsvp', mine.id); }
      else { await create('EventRsvp', { event_id: e.id, rider_name: st.me?.display_name ?? 'Rider', rider_avatar: st.me?.avatar_url ?? '' }); success(); }
    } catch { warn(); } finally { setBusy(null); }
  };
  const plan = () => (st.uid ? setOpen(true) : router.push('/login'));
  return (
    <View style={s.screen}>
      <ScreenTop brand />
      <FlatList
        data={st.isLoading ? [] : events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={content}
        ItemSeparatorComponent={() => <View style={{ height: space['3'] }} />}
        ListHeaderComponent={<View style={{ marginBottom: space['4'] }}>
          <PageHeader eyebrow="Ride calendar" title="Who's riding out?" description="All paces welcome. Post a meet-up and your crew — plus riders whose garage matches — can join in."
            actions={<View style={{ flexDirection: 'row', gap: space['2'] }}><Button label="Groups" icon="users" size="sm" variant="outline" onPress={() => router.push('/groups')} testID="open-groups" /><Button label="Plan a ride" icon="plus" size="sm" onPress={plan} testID="plan-ride" /></View>} />
          {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : null}
          {st.isLoading ? <LoadingBlock label="Loading events…" /> : null}
        </View>}
        renderItem={({ item: e }) => {
          const going = st.rsvps.filter((r) => r.event_id === e.id);
          const me = !!st.uid && going.some((r) => r.created_by_id === st.uid);
          return (
            <Panel glow={me} style={{ gap: space['3'] }}>
              <Pressable accessibilityRole="link" accessibilityLabel={'View ride: ' + e.title} style={{ gap: space['3'] }} onPress={() => router.push({ pathname: '/events/[eventId]', params: { eventId: e.id } })} testID={'event-' + e.id}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Mono size={T.h3.size} accent>{eventDate(e.event_date).toUpperCase()}{e.meet_time ? ' · ' + e.meet_time : ''}</Mono>
                <View style={{ flexDirection: 'row', gap: space['2'] }}><EventChip />{isDemo(e) ? <Chip small label="Demo" /> : null}{e.pace ? <Chip small label={e.pace} /> : null}</View>
              </View>
              <Heading level={3}>{e.title}</Heading>
              {e.cover_url ? <MediaImage uri={e.cover_url} style={{ height: M.rideRoute, borderRadius: radii.control, backgroundColor: C.border }} contentFit="cover" /> : null}
              {e.description ? <Body muted numberOfLines={3}>{e.description}</Body> : null}
              <View style={[s.row, { gap: space['2'] }]}><Feather name="map-pin" size={M.icon} color={C.muted} /><Text style={s.hint}>{e.meet_location || e.region || 'Location TBC'}</Text></View>
              <Text style={s.hint}>{e.ride_type ?? 'Ride'} · hosted by {e.organizer_name ?? 'a rider'}</Text>
              {e.invite_types?.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>{e.invite_types.map((b) => <Chip small key={b} label={b} />)}</View> : null}
              </Pressable>
              <View style={[s.row, { justifyContent: 'space-between', marginTop: space['1'] }]}>
                <Button size="sm" label={me ? "You're going" : "I'm in"} icon={me ? 'check' : 'plus'} variant={me ? 'soft' : 'primary'} loading={busy === e.id} onPress={() => toggle(e)} testID={'rsvp-' + e.id} />
                <Caps>{going.length} going</Caps>
              </View>
            </Panel>
          );
        }}
        ListEmptyComponent={st.isLoading || st.isError ? undefined : <EmptyState icon="calendar" title="No group rides posted" description="Be the organiser — pick a coffee stop, a time, and a pace everyone can enjoy." action={<Button label="Plan a ride" icon="plus" onPress={plan} />} />}
      />
      <EventForm open={open} onClose={() => setOpen(false)} />
    </View>
  );
}
