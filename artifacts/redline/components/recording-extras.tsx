import { Feather } from '@expo/vector-icons';
import { getGetRideEventSuggestionsQueryKey, useGetRideEventSuggestions } from '@workspace/api-client-react';
import React from 'react';
import { Platform, Text, View } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { useSocial } from '@/components/social';
import { useRedline } from '@/lib/data';
import type { RedEvent } from '@/lib/types';

export { RideMap } from '@/components/ride-map';

/** Explains location access before the system prompt. Shown only when the rider taps Start. */
export function PermissionPrimer({ onContinue, onCancel }: { onContinue: () => void; onCancel?: () => void }) {
  const steps: { icon: React.ComponentProps<typeof Feather>['name']; title: string; body: string }[] = [
    { icon: 'map-pin', title: 'First: While using the app', body: 'Lets MotoTrack draw your route while the ride screen is open.' },
    Platform.OS === 'android'
      ? { icon: 'bell', title: 'Then: a ride notification', body: 'Android shows a notification while recording so tracking keeps going with the screen locked.' }
      : { icon: 'lock', title: 'Then: Always, for this ride', body: 'Asked now, at your first Start, so tracking keeps going with your phone pocketed and locked.' },
    { icon: 'eye-off', title: 'Never shared live', body: 'Nobody sees where you are while you ride. Matching only happens after you save.' },
  ];
  return (
    <Panel glow style={{ gap: space['4'] }} testID="permission-primer">
      <Caps style={{ color: C.chalk }}>Location access</Caps>
      <Heading level={2}>Pocket the phone, we will log the miles</Heading>
      {steps.map((st) => (
        <View key={st.title} style={{ flexDirection: 'row', gap: space['3'] }}>
          <Feather name={st.icon} size={M.icon} color={C.teal} style={{ marginTop: space['1'] }} />
          <View style={{ flex: 1, gap: space['1'] }}>
            <Text style={s.label}>{st.title}</Text>
            <Body muted>{st.body}</Body>
          </View>
        </View>
      ))}
      <Text style={s.hint}>Tracking stops if you force-quit the app. You can change access anytime in system settings.</Text>
      <Button label="Continue" icon="navigation" onPress={onContinue} testID="permission-continue" />
      {onCancel ? <Button label="Not now" variant="ghost" onPress={onCancel} testID="permission-cancel" /> : null}
    </Panel>
  );
}

/** Manual event/group tagging on save, with RSVP-overlap event suggestions from the server. */
export function RideSaveAssociations({ eventId, groupId, onEventChange, onGroupChange, startedAt, endedAt, disabled }: {
  eventId: string | null; groupId: string | null; onEventChange: (id: string | null) => void; onGroupChange: (id: string | null) => void;
  startedAt: number; endedAt: number; disabled?: boolean;
}) {
  const st = useRedline();
  const social = useSocial();
  const ok = !!st.uid && endedAt > startedAt;
  const params = { started_at: startedAt, ended_at: endedAt };
  const sug = useGetRideEventSuggestions(params, { query: { enabled: ok, queryKey: [...getGetRideEventSuggestionsQueryKey(params), st.uid ?? ''] } });
  const suggested = ((sug.data ?? []) as unknown as RedEvent[]);
  const sugIds = new Set(suggested.map((e) => e.id));
  const rsvpd = st.events.filter((e) => st.rsvps.some((r) => r.event_id === e.id && r.created_by_id === st.uid));
  const events = [...suggested, ...rsvpd.filter((e) => !sugIds.has(e.id))].slice(0, 8);
  const groups = (social.data?.groups ?? []).filter((g) => g.status !== 'expired').slice(0, 8);
  if (!st.uid) return null;
  return (
    <Panel style={{ gap: space['3'] }} testID="ride-associations">
      <Caps style={{ color: C.chalk }}>Part of something?</Caps>
      <Body muted>Tag this ride to an event or group ride. Your own ride still saves and counts on its own.</Body>
      <Caps>Event</Caps>
      {sug.isLoading && ok ? <Skeleton shape="line" /> : null}
      {sug.isError ? <Text style={s.hint}>Could not check your RSVPs for overlaps. You can still pick an event below.</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
        <Chip label="No event" active={!eventId} disabled={disabled} onPress={() => onEventChange(null)} />
        {events.map((e) => (
          <Chip key={e.id} label={(sugIds.has(e.id) ? 'Suggested: ' : '') + e.title} active={eventId === e.id} disabled={disabled} onPress={() => onEventChange(e.id)} testID={'assoc-event-' + e.id} />
        ))}
      </View>
      {events.length === 0 && !sug.isLoading ? <Text style={s.hint}>No RSVP'd events overlap this ride.</Text> : null}
      <Caps>Group ride</Caps>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
        <Chip label="No group" active={!groupId} disabled={disabled} onPress={() => onGroupChange(null)} />
        {groups.map((g) => <Chip key={g.id} label={g.name} active={groupId === g.id} disabled={disabled} onPress={() => onGroupChange(g.id)} testID={'assoc-group-' + g.id} />)}
      </View>
      {groups.length === 0 ? <Text style={s.hint}>No active group rides. Start or join one from Groups.</Text> : null}
    </Panel>
  );
}
