import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, FlatList, Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getMyEvents, getNearbyEvents, type EventArea } from '@workspace/api-client-react';
import { EventAreaField } from '@/components/EventAreaField';
import { currentEventArea } from '@/lib/event-location';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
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
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { eventDate, isDemo } from '@/lib/geo';
import { formatEventTime } from '@/lib/event-time';
import type { RedEvent } from '@/lib/types';


export default function Events() {
  const st = useRedline();
  const { create, remove } = useWrite();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<'nearby' | 'mine'>('nearby');
  const [area, setArea] = useState<EventArea | null>(null);
  const [manual, setManual] = useState(false);
  const [chooseArea, setChooseArea] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const focused = useIsFocused();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['regional-events', st.uid, mode, area?.lat, area?.lng, page],
    enabled: focused && (mode === 'mine' ? !!st.uid : !!area && !locating),
    queryFn: () => mode === 'mine' ? getMyEvents({ page }) : getNearbyEvents({ lat: area!.lat, lng: area!.lng, page }),
    staleTime: 60000,
  });
  useEffect(() => { if (!focused && !manual) setArea(null); }, [focused, manual]);
  // Tab focus and returning to the foreground refresh a current area. No timer,
  // background location watcher, or lower-quality recording GPS configuration.
  useFocusEffect(useCallback(() => {
    if (manual || mode !== 'nearby') return;
    let live = true, revision = 0;
    const locate = async () => {
      const turn = ++revision;
      setLocating(true); setArea(null); setLocationError(null); setPage(1);
      try { const next = await currentEventArea(false, st.uid); if (live && turn === revision) setArea(next); }
      catch (e) { if (live && turn === revision) setLocationError(e instanceof Error ? e.message : 'Choose a city to see nearby events.'); }
      finally { if (live && turn === revision) setLocating(false); }
    };
    void locate();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void locate();
      else { revision++; setArea(null); setLocating(false); }
    });
    return () => { live = false; revision++; listener.remove(); };
  }, [manual, mode, st.uid]));
  const events = (q.data?.items ?? []) as unknown as RedEvent[];
  const toggle = async (e: RedEvent) => {
    if (!st.uid) { router.push('/login'); return; }
    const mine = e.my_rsvp_id;
    setBusy(e.id); setActionError(null);
    try {
      if (mine) { tap(); await remove('EventRsvp', mine); }
      else { await create('EventRsvp', { event_id: e.id, rider_name: st.me?.display_name ?? 'Rider', rider_avatar: st.me?.avatar_url ?? '' }); success(); }
      await qc.invalidateQueries({ queryKey: ['regional-events'] });
    } catch (error) { warn(); setActionError(errMsg(error, 'Could not update your RSVP. Please try again.')); } finally { setBusy(null); }
  };
  const plan = () => (st.uid ? setOpen(true) : router.push('/login'));
  return (
    <View style={s.screen}>
      <ScreenTop brand />
      <FlatList
        data={locating ? [] : events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={content}
        ItemSeparatorComponent={() => <View style={{ height: space['3'] }} />}
        ListHeaderComponent={<View style={{ marginBottom: space['4'] }}>
          <PageHeader eyebrow="Ride calendar" title="Who's riding out?" description="All paces welcome. Post a meet-up and your crew — plus riders whose garage matches — can join in."
            actions={<View style={{ flexDirection: 'row', gap: space['2'] }}><Button label="Groups" icon="users" size="sm" variant="outline" onPress={() => router.push('/groups')} testID="open-groups" /><Button label="Plan a ride" icon="plus" size="sm" onPress={plan} testID="plan-ride" /></View>} />
          <View style={{ flexDirection: 'row', gap: space['2'], marginBottom: space['3'] }}>
            <Button label="Nearby" size="sm" variant={mode === 'nearby' ? 'primary' : 'outline'} onPress={() => { if (!manual) setArea(null); setMode('nearby'); setPage(1); }} testID="events-nearby" />
            <Button label="Going / My events" size="sm" variant={mode === 'mine' ? 'primary' : 'outline'} onPress={() => { setMode('mine'); setPage(1); }} testID="events-mine" />
          </View>
          {mode === 'nearby' ? <View style={{ gap: space['3'] }}>
            {area ? <><Body muted>Within 160 km (about 100 mi) of {area.label}. {manual ? 'Browsing your chosen area.' : 'Your current area.'}</Body>
              <Button label={chooseArea ? 'Keep this area' : 'Change area'} variant="ghost" size="sm" onPress={() => setChooseArea(!chooseArea)} /></> : null}
            {!locating && (!area || chooseArea) ? <EventAreaField value={area} onSelect={(next, source) => {
              setArea(next); setManual(source === 'search'); setChooseArea(false); setLocationError(null); setPage(1);
            }} /> : null}
            {locationError ? <Body muted>{locationError}</Body> : null}
          </View> : <Body muted>Your hosted and Going events, wherever they are—including older events without a map area.</Body>}
          {mode === 'mine' && !st.uid ? <Button label="Sign in to see your events" onPress={() => router.push('/login')} /> : null}
          {q.isError ? <ErrorState onRetry={() => { void q.refetch(); }} error={q.error} /> : null}
          {locating || q.isLoading ? <LoadingBlock label={locating ? 'Finding your area…' : 'Loading events…'} /> : null}
          {actionError ? <Message text={actionError} /> : null}
        </View>}
        renderItem={({ item: e }) => {
          const going = st.rsvps.filter((r) => r.event_id === e.id);
          const me = !!e.my_rsvp_id;
          return (
            <Panel glow={me} style={{ gap: space['3'] }}>
              <Pressable accessibilityRole="link" accessibilityLabel={'View ride: ' + e.title} style={{ gap: space['3'] }} onPress={() => router.push({ pathname: '/events/[eventId]', params: { eventId: e.id } })} testID={'event-' + e.id}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Mono size={T.h3.size} accent>{eventDate(e.event_date).toUpperCase()}</Mono>
                <View style={{ flexDirection: 'row', gap: space['2'] }}><EventChip />{isDemo(e) ? <Chip small label="Demo" /> : null}{e.pace ? <Chip small label={e.pace} /> : null}</View>
              </View>
              <Heading level={3}>{e.title}</Heading>
              <Text style={s.hint}>{e.starts_at ? formatEventTime(e.starts_at, e.timezone || 'UTC') :
                e.meet_time ? `${e.meet_time} · ${e.timezone || 'UTC'}` : 'Time TBC'}</Text>
              {e.cover_url ? <MediaImage uri={e.cover_url} style={{ height: M.rideRoute, borderRadius: radii.control, backgroundColor: C.border }} contentFit="cover" /> : null}
              {e.description ? <Body muted numberOfLines={3}>{e.description}</Body> : null}
              <View style={[s.row, { gap: space['2'] }]}><Feather name="map-pin" size={M.icon} color={C.muted} /><Text style={s.hint}>{e.meet_location || e.region || 'Location TBC'}</Text></View>
              <Text style={s.hint}>{e.ride_type ?? 'Ride'} · hosted by {e.organizer_name ?? 'a rider'}</Text>
              {typeof e.distance_km === 'number' ? <Text style={s.hint}>{Math.round(e.distance_km)} km from the selected area</Text> : null}
              {e.location_lat == null ? <Text style={s.hint}>Area not set · not listed in Nearby</Text> : null}
              {e.invite_types?.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>{e.invite_types.map((b) => <Chip small key={b} label={b} />)}</View> : null}
              </Pressable>
              <View style={[s.row, { justifyContent: 'space-between', marginTop: space['1'] }]}>
                <Button size="sm" label={me ? "You're going" : "I'm in"} icon={me ? 'check' : 'plus'} variant={me ? 'soft' : 'primary'} loading={busy === e.id} onPress={() => toggle(e)} testID={'rsvp-' + e.id} />
                <Caps>{e.going_count ?? going.length} going</Caps>
              </View>
            </Panel>
          );
        }}
        ListEmptyComponent={locating || q.isLoading || q.isError || (mode === 'nearby' ? !area : !st.uid) ? undefined :
          <EmptyState icon="calendar" title={mode === 'nearby' ? 'No nearby rides posted' : 'No events yet'} description={mode === 'nearby' ? 'No upcoming events within 160 km of this area. Choose another area or plan a local ride.' : 'Events you host or join will stay here, even while you travel.'} action={<Button label="Plan a ride" icon="plus" onPress={plan} />} />}
        ListFooterComponent={page > 1 || q.data?.has_more ? <View style={{ gap: space['3'], marginTop: space['3'] }}>
          {page > 1 ? <Button label="Previous events" variant="outline" onPress={() => setPage(p => p - 1)} /> : null}
          {q.data?.has_more ? <Button label="More events" variant="outline" onPress={() => setPage(p => p + 1)} /> : null}
        </View> : undefined}
      />
      <EventForm open={open} onClose={() => { setOpen(false); void qc.invalidateQueries({ queryKey: ['regional-events'] }); }} />
    </View>
  );
}
