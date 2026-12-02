import { Feather } from '@expo/vector-icons';
import { getGetSharedRideEventQueryKey, useGetSharedRideEvent } from '@workspace/api-client-react';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { EventMeetingPointField } from '@/components/EventMeetingPointField';
import { EventMeetingMap } from '@/components/event-meeting-map';
import { Linking, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { MediaImage } from '@/components/media';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, T, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading, Mono, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { RideMap } from '@/components/ride-map';
import { EventChip, RiderRow, inviteLink, ridePoints } from '@/components/social';
import { ErrorState, ScreenTop, content } from '@/components/ui';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { duration, eventDate, fmtNum } from '@/lib/geo';
import { formatEventTime } from '@/lib/event-time';
import { trCount } from '@/lib/localization/runtime';
import type { RedEvent, Ride } from '@/lib/types';
import { CommunityScreeningNotice } from '@/components/community';
import { EventHostLine, OfficialEventBadge, canManageEvent } from '@/components/official-event';
import { isOfficialEvent } from '@/lib/types';

export default function EventDetail() {
  const { eventId, code } = useLocalSearchParams<{ eventId: string; code?: string }>();
  const id = String(eventId ?? '');
  const st = useRedline();
  const { create, remove, update } = useWrite();
  const qc = useQueryClient();
  const [areaEditor, setAreaEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const q = useGetSharedRideEvent(id, { query: { enabled: !!id && !!st.uid, queryKey: [...getGetSharedRideEventQueryKey(id), st.uid ?? ''] } });
  const local = st.events.find((e) => e.id === id);
  const ev = ((q.data?.event as unknown as RedEvent | undefined) ?? local);
  const top = <ScreenTop back backLabel="Events" />;
  if (st.isLoading || (q.isLoading && !local)) return <View style={s.screen}>{top}<View style={content}><Skeleton h={M.mapHeight} /><Skeleton h={160} /></View></View>;
  if (!ev) return <View style={s.screen}>{top}<View style={content}>{q.isError ? <ErrorState onRetry={() => { void q.refetch(); }} error={q.error ?? undefined} /> :
    <EmptyState icon="calendar" title="Event not found" description="It may have been removed, or the invite has expired." action={<Button label="All events" onPress={() => router.navigate('/events')} />} />}</View></View>;
  const going = st.rsvps.filter((r) => r.event_id === ev.id);
  const mine = st.uid ? going.find((r) => r.created_by_id === st.uid) : undefined;
  const rides = (q.data?.rides ?? []) as unknown as Ride[];
  const rsvp = async () => {
    if (!st.uid) { router.push('/login'); return; }
    setBusy(true); setErr(null);
    try {
      if (mine) { tap(); await remove('EventRsvp', mine.id); }
      else { await create('EventRsvp', { event_id: ev.id, rider_name: st.me?.display_name ?? 'Rider', rider_avatar: st.me?.avatar_url ?? '' }); success(); }
      void q.refetch();
    } catch (e) { warn(); setErr(errMsg(e, 'Could not update your RSVP.')); } finally { setBusy(false); }
  };
  const inviteCode = ev.invite_code ?? (code ? String(code) : null);
  const link = inviteCode ? inviteLink('/events/' + ev.id, inviteCode) : null;
  const share = async () => {
    if (!link) return;
    tap();
    try { await Share.share({ title: ev.title, message: 'Ride with us: ' + ev.title + ' ' + link, url: link }); } catch { warn(); }
  };
  const eventZone = ev.timezone || 'UTC';
  const windowText = ev.starts_at ? formatEventTime(ev.starts_at, eventZone) + (ev.ends_at ? ' to ' + formatEventTime(ev.ends_at, eventZone) : '') : eventDate(ev.event_date) + (ev.meet_time ? ' · ' + ev.meet_time : '');
  return (
    <View style={s.screen}>
      {top}
      <ScrollView contentContainerStyle={content}>
        {ev.cover_url ? <MediaImage uri={ev.cover_url} style={{ height: M.mapHeight, borderRadius: radii.card, backgroundColor: C.border }} contentFit="cover" /> : null}
        <View style={[s.row, { justifyContent: 'space-between' }]}><Mono size={T.h3.size} accent>{windowText.toUpperCase()}</Mono><EventChip /></View>
        <OfficialEventBadge event={ev} testID="event-official" />
        <Heading level={1}>{ev.title}</Heading>
        <Text style={s.hint}>Times in {eventZone}</Text>
        <View style={[s.row, { gap: space['2'] }]}><Feather name="map-pin" size={M.icon} color={C.muted} /><Text style={s.hint}>{ev.meet_location || ev.region || 'Location TBC'}</Text></View>
        {ev.location_lat != null && ev.location_lng != null ? <>
          <EventMeetingMap center={{ lat: ev.location_lat, lng: ev.location_lng, label: ev.region || 'Event area', timezone: eventZone }}
            point={{ lat: ev.location_lat, lng: ev.location_lng }} onPick={() => {}} />
          <Button label="Open map" icon="map-pin" variant="outline" size="sm" testID="event-open-map"
            onPress={() => { void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location_lat + ',' + ev.location_lng)}`)
              .catch(() => setErr('Could not select an area. Try again.')); }} />
        </> : null}
        <EventHostLine event={ev} prefix={(ev.ride_type ?? 'Ride') + (ev.pace ? ' · ' + ev.pace : '')} testID="event-host" />
        {isOfficialEvent(ev) ? <Body muted>Organized by the MotoTrack team. Giveaway and sponsor details, if any, are in the description.</Body> : null}
        {ev.description ? <Body muted>{ev.description}</Body> : null}
        <Message text={err} />
        {canManageEvent(ev, st.uid) ? <Panel style={{ gap: space['3'] }}>
          <CommunityScreeningNotice privateOption={false} testID="event-edit-screening-notice" />
          <Button label={areaEditor ? 'Keep event area' : ev.location_lat == null ? 'Set event area' : 'Change event area'} variant="outline" size="sm"
            onPress={() => setAreaEditor(!areaEditor)} testID="edit-event-area" />
          {ev.location_lat == null ? <Body muted>Set a public area so nearby riders can find this event.</Body> : null}
          {areaEditor ? <><Body muted>This changes the public meeting point, not the event’s scheduled times.</Body>
            <EventMeetingPointField disabled={busy} scheduleTimezone={eventZone} value={ev.location_lat == null || ev.location_lng == null ? null :
              { lat: ev.location_lat, lng: ev.location_lng, label: ev.region || 'Event area', timezone: eventZone }}
              onSelect={async area => {
                setBusy(true); setErr(null);
                try {
                  await update('Event', ev.id, { location_lat: area.lat, location_lng: area.lng, region: area.label });
                  await Promise.all([q.refetch(), qc.invalidateQueries({ queryKey: ['regional-events'] })]);
                  setAreaEditor(false); success();
                } catch (e) { setErr(errMsg(e, 'Could not update the event area. Please try again.')); throw e; }
                finally { setBusy(false); }
              }} /></> : null}
        </Panel> : null}
        <View style={{ flexDirection: 'row', gap: space['3'] }}>
          <Button label={!st.uid ? 'Sign in to RSVP' : mine ? "You're going" : "I'm in"} icon={mine ? 'check' : 'plus'} variant={mine ? 'soft' : 'primary'} loading={busy} onPress={rsvp} style={{ flex: 1 }} testID="event-rsvp" />
          <Button label="Share invite" icon="share" variant="outline" onPress={share} disabled={!link} style={{ flex: 1 }} testID="event-share" />
        </View>
        {mine ? <Button label="Record for this event" icon="navigation" onPress={() => router.push({ pathname: '/record', params: { eventId: ev.id } })} testID="event-record" /> : null}
        {mine ? <Button label="Event reminder settings" icon="bell" variant="ghost"
          onPress={() => router.push('/profile')} testID="event-reminder-settings" /> : null}
        <Caps>{going.length} going</Caps>
        <Panel style={{ gap: space['4'] }}>
          <Caps style={{ color: C.chalk }}>Event rides</Caps>
          {!st.uid ? <Body muted>Sign in to see rides tagged to this event.</Body> : q.isLoading ? <Skeleton h={M.mapHeight} /> : q.isError ? (
            <Button label="Retry loading rides" icon="refresh-cw" variant="outline" onPress={() => { void q.refetch(); }} />
          ) : rides.length === 0 ? <Body muted>No rides tagged yet. Riders tag this event when they save, or we suggest it if their ride overlaps their RSVP.</Body> : (
            <>
              <RideMap points={[]} routes={rides.map((r) => ridePoints(r)).filter((p) => p.length > 1)} />
              <View style={{ flexDirection: 'row', gap: space['2'] }}>
                <StatBlock label="Combined" value={fmtNum(q.data?.distance_mi ?? 0, 1)} unit="mi" accent size={M.rideStat} />
                <StatBlock label="Time" value={duration(q.data?.duration_min)} size={M.rideStat} />
                <StatBlock label="Rides" value={rides.length} size={M.rideStat} />
              </View>
              {rides.map((r) => (
                <Pressable key={r.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } })} style={[s.row, { minHeight: M.touch }]}>
                  <View style={{ flex: 1 }}><Text style={s.label} numberOfLines={1}>{r.title}</Text><Text style={s.hint}>{r.rider_name ?? 'Rider'}</Text></View>
                  <Text><Mono size={T.h3.size} accent>{fmtNum(r.distance_mi ?? 0, 1)}</Mono><Text style={s.unit}> mi</Text></Text>
                </Pressable>
              ))}
              <Text style={s.hint}>Routes only include what each rider allows you to see.</Text>
            </>
          )}
        </Panel>
        {q.data?.members.length ? (
          <Panel style={{ gap: space['2'] }}>
            <Caps style={{ color: C.chalk }}>{trCount('riders', q.data.members.length)}</Caps>
            {q.data.members.map((m) => <RiderRow key={m.user_id} rider={m} onPress={() => router.push({ pathname: '/riders/[riderId]', params: { riderId: m.user_id } })} />)}
          </Panel>
        ) : null}
      </ScrollView>
    </View>
  );
}
