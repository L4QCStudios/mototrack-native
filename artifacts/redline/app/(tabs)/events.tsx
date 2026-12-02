import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useGetMyEvents, useGetNearbyEvents, type EventArea } from '@workspace/api-client-react';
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
import { EventHostLine, OfficialEventBadge, officialPanelStyle } from '@/components/official-event';
import { EventChip } from '@/components/social';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { eventDate, isDemo } from '@/lib/geo';
import { formatEventTime } from '@/lib/event-time';
import { trCount } from '@/lib/localization/runtime';
import type { RedEvent } from '@/lib/types';


export default function Events() {
  const st = useRedline();
  const { create, remove } = useWrite();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<'nearby' | 'mine'>('nearby');
  const [selection, setSelection] = useState<{ owner: string | null; area: EventArea | null; manual: boolean }>({
    owner: st.uid, area: null, manual: false,
  });
  // A chosen browsing area is temporary, not a profile preference or a default
  // for the next account signing in on this phone.
  const area = selection.owner === st.uid ? selection.area : null;
  const manual = selection.owner === st.uid && selection.manual;
  const [locationRevision, setLocationRevision] = useState(0);
  const permissionRequest = useRef<{ owner: string | null } | null>(null);
  const [chooseArea, setChooseArea] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const focused = useIsFocused();
  const qc = useQueryClient();
  const nearby = useGetNearbyEvents({ lat: area?.lat ?? 0, lng: area?.lng ?? 0, page }, { query: {
    queryKey: ['regional-events', st.uid, mode, area?.lat, area?.lng, page],
    enabled: focused && mode === 'nearby' && !!area && !locating,
    staleTime: 60000,
  } });
  // Commitments are account-owned, never filtered by the viewer's GPS, and
  // remain available even while discovery is finding a location or has failed.
  const mine = useGetMyEvents({ page: mode === 'mine' ? page : 1 }, { query: {
    queryKey: ['regional-events', st.uid, 'mine', mode === 'mine' ? page : 1],
    enabled: focused && !!st.uid,
    staleTime: 60000,
  } });
  const q = mode === 'mine' ? mine : nearby;
  const commitments = (mine.data?.items ?? []) as unknown as RedEvent[];
  const followPhone = () => {
    permissionRequest.current = { owner: st.uid };
    setSelection({ owner: st.uid, area: null, manual: false });
    setChooseArea(false); setMode('nearby'); setPage(1);
    // Also refresh when Nearby is already selected; a same-value mode update
    // alone does not rerun the focus effect.
    setLocationRevision(revision => revision + 1);
  };
  useEffect(() => {
    if (!focused && !manual) setSelection({ owner: st.uid, area: null, manual: false });
  }, [focused, manual, st.uid]);
  // Tab focus and returning to the foreground refresh a current area. No timer,
  // background location watcher, or lower-quality recording GPS configuration.
  useFocusEffect(useCallback(() => {
    let live = true, revision = 0;
    void qc.invalidateQueries({ queryKey: ['regional-events', st.uid] });
    const locate = async (ask = false) => {
      if (manual || mode !== 'nearby') return;
      const turn = ++revision;
      setLocating(true); setSelection({ owner: st.uid, area: null, manual: false }); setLocationError(null); setPage(1);
      try {
        const next = await currentEventArea(ask, st.uid);
        if (live && turn === revision) setSelection({ owner: st.uid, area: next, manual: false });
      }
      catch (e) { if (live && turn === revision) setLocationError(e instanceof Error ? e.message : 'Choose a city to see nearby events.'); }
      finally { if (live && turn === revision) setLocating(false); }
    };
    const request = permissionRequest.current;
    permissionRequest.current = null;
    if (manual || mode !== 'nearby') setLocating(false);
    else void locate(!!request && request.owner === st.uid);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void qc.invalidateQueries({ queryKey: ['regional-events', st.uid] });
        void locate();
      } else {
        revision++;
        if (!manual && mode === 'nearby') setSelection({ owner: st.uid, area: null, manual: false });
        setLocating(false);
      }
    });
    return () => { live = false; revision++; listener.remove(); };
  }, [manual, mode, st.uid, qc, locationRevision]));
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
        data={mode === 'nearby' && locating ? [] : events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={content}
        ItemSeparatorComponent={() => <View style={{ height: space['3'] }} />}
        ListHeaderComponent={<View style={{ marginBottom: space['4'] }}>
          <PageHeader eyebrow="Ride calendar" title="Who's riding out?" description="All paces welcome. Post a meet-up and your crew — plus riders whose garage matches — can join in."
            actions={<View style={{ flexDirection: 'row', gap: space['2'] }}><Button label="Groups" icon="users" size="sm" variant="outline" onPress={() => router.push('/groups')} testID="open-groups" /><Button label="Plan a ride" icon="plus" size="sm" onPress={plan} testID="plan-ride" /></View>} />
          <View style={{ flexDirection: 'row', gap: space['2'], marginBottom: space['3'] }}>
            <Button label="Nearby" size="sm" variant={mode === 'nearby' ? 'primary' : 'outline'} onPress={followPhone} testID="events-nearby" />
            <Button label="Going / My events" size="sm" variant={mode === 'mine' ? 'primary' : 'outline'} onPress={() => { setMode('mine'); setPage(1); }} testID="events-mine" />
          </View>
          {mode === 'nearby' && st.uid ? <Panel style={{ gap: space['3'], marginBottom: space['3'] }} testID="events-commitments">
            <Caps>Going / My events</Caps>
            <Body muted>Your hosted and Going events, wherever they are—including older events without a map area.</Body>
            {mine.isLoading ? <LoadingBlock label="Loading events…" /> : null}
            {mine.isError ? <ErrorState onRetry={() => { void mine.refetch(); }} error={mine.error ?? undefined} /> : null}
            {commitments.slice(0, 3).map(event => <Pressable key={event.id} accessibilityRole="link"
              accessibilityLabel={'View ride: ' + event.title} testID={'committed-event-' + event.id}
              style={{ gap: space['1'], minHeight: M.touch, justifyContent: 'center' }}
              onPress={() => router.push({ pathname: '/events/[eventId]', params: { eventId: event.id } })}>
              <OfficialEventBadge event={event} testID={'committed-event-official-' + event.id} />
              <Heading level={3}>{event.title}</Heading>
              <Body muted>{eventDate(event.event_date)}{event.region ? ' · ' + event.region : ''}</Body>
            </Pressable>)}
            <Button label="View all" variant="outline" size="sm" onPress={() => { setMode('mine'); setPage(1); }} testID="events-commitments-all" />
          </Panel> : null}
          {mode === 'nearby' ? <View style={{ gap: space['3'] }}>
            {area ? <><Body muted>Within 160 km (about 100 mi) of {area.label}. {manual ? 'Browsing your chosen area.' : 'Your current area.'}</Body>
              <Button label={chooseArea ? 'Keep this area' : 'Change area'} variant="ghost" size="sm" onPress={() => setChooseArea(!chooseArea)} />
              {manual ? <Button label="Use current area" icon="map-pin" variant="soft" size="sm" onPress={followPhone} testID="events-follow-phone" /> : null}</> : null}
            {!locating && (!area || chooseArea) ? <EventAreaField value={area} onSelect={(next, source) => {
              setSelection({ owner: st.uid, area: next, manual: source !== 'current' }); setChooseArea(false); setLocationError(null); setPage(1);
            }} /> : null}
            {locationError ? <Body muted>{locationError}</Body> : null}
          </View> : <Body muted>Your hosted and Going events, wherever they are—including older events without a map area.</Body>}
          {mode === 'mine' && !st.uid ? <Button label="Sign in to see your events" onPress={() => router.push('/login')} /> : null}
          {q.isError ? <ErrorState onRetry={() => { void q.refetch(); }} error={q.error} /> : null}
          {q.data && !q.isLoading && !q.isError && !(mode === 'nearby' && locating) ? <Caps>{trCount('events', events.length)}</Caps> : null}
          {(mode === 'nearby' && locating) || q.isLoading ? <LoadingBlock label={mode === 'nearby' && locating ? 'Finding your area…' : 'Loading events…'} /> : null}
          {actionError ? <Message text={actionError} /> : null}
        </View>}
        renderItem={({ item: e }) => {
          const going = st.rsvps.filter((r) => r.event_id === e.id);
          const me = !!e.my_rsvp_id;
          return (
            <Panel glow={me} style={[{ gap: space['3'] }, officialPanelStyle(e)]} testID={'event-card-' + e.id}>
              <Pressable accessibilityRole="link" accessibilityLabel={'View ride: ' + e.title} style={{ gap: space['3'] }} onPress={() => router.push({ pathname: '/events/[eventId]', params: { eventId: e.id } })} testID={'event-' + e.id}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Mono size={T.h3.size} accent>{eventDate(e.event_date).toUpperCase()}</Mono>
                <View style={{ flexDirection: 'row', gap: space['2'] }}><EventChip />{isDemo(e) ? <Chip small label="Demo" /> : null}{e.pace ? <Chip small label={e.pace} /> : null}</View>
              </View>
              <OfficialEventBadge event={e} testID={'event-official-' + e.id} />
              <Heading level={3}>{e.title}</Heading>
              <Text style={s.hint}>{e.starts_at ? formatEventTime(e.starts_at, e.timezone || 'UTC') :
                e.meet_time ? `${e.meet_time} · ${e.timezone || 'UTC'}` : 'Time TBC'}</Text>
              {e.cover_url ? <MediaImage uri={e.cover_url} style={{ height: M.rideRoute, borderRadius: radii.control, backgroundColor: C.border }} contentFit="cover" /> : null}
              {e.description ? <Body muted numberOfLines={3}>{e.description}</Body> : null}
              <View style={[s.row, { gap: space['2'] }]}><Feather name="map-pin" size={M.icon} color={C.muted} /><Text style={s.hint}>{e.meet_location || e.region || 'Location TBC'}</Text></View>
              <EventHostLine event={e} prefix={e.ride_type ?? 'Ride'} testID={'event-host-' + e.id} />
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
