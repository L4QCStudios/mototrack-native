import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { EventForm } from '@/components/forms';
import { Body, Button, Caps, Chip, Display, EmptyState, ErrorState, LoadingBlock, Mono, PageHeader, Panel, ScreenTop, s, success, tap, warn } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useRedline, useWrite } from '@/lib/data';
import { eventDate, isDemo } from '@/lib/geo';
import type { RedEvent } from '@/lib/types';

const C = colors.dark;

export default function Events() {
  const t = useColors();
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
      <ScreenTop back backLabel="Home" />
      <FlatList
        data={st.isLoading ? [] : events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={s.content}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        ListHeaderComponent={<View style={{ marginBottom: 14 }}>
          <PageHeader eyebrow="Ride calendar" title="Who's riding out?" description="All paces welcome. Post a meet-up and your crew — plus riders whose garage matches — can join in."
            actions={<Button label="Plan a ride" icon="plus" size="sm" onPress={plan} testID="plan-ride" />} />
          {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : null}
          {st.isLoading ? <LoadingBlock label="Loading events…" /> : null}
        </View>}
        renderItem={({ item: e }) => {
          const going = st.rsvps.filter((r) => r.event_id === e.id);
          const me = !!st.uid && going.some((r) => r.created_by_id === st.uid);
          return (
            <Panel glow={me} style={{ gap: 10 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Mono size={14} accent>{eventDate(e.event_date).toUpperCase()}{e.meet_time ? ' · ' + e.meet_time : ''}</Mono>
                <View style={{ flexDirection: 'row', gap: 6 }}>{isDemo(e) ? <Chip small label="Demo" /> : null}{e.pace ? <Chip small label={e.pace} /> : null}</View>
              </View>
              <Display size={24}>{e.title}</Display>
              {e.description ? <Body muted style={{ fontSize: 14 }}>{e.description}</Body> : null}
              <View style={[s.row, { gap: 6 }]}><Feather name="map-pin" size={13} color={C.mutedForeground} /><Text style={s.hint}>{e.meet_location || e.region || 'Location TBC'}</Text></View>
              <Text style={s.hint}>{e.ride_type ?? 'Ride'} · hosted by {e.organizer_name ?? 'a rider'}</Text>
              {e.invite_types?.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{e.invite_types.map((b) => <Chip small key={b} label={b} />)}</View> : null}
              <View style={[s.row, { justifyContent: 'space-between', marginTop: 4 }]}>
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
