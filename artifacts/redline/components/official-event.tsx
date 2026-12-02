import React from 'react';
import { Text, View } from 'react-native';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { Logo } from '@workspace/mototrack-ui/components/native/logo';
import { C, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { isOfficialEvent, type RedEvent } from '@/lib/types';

/** Official label: exact DS mark + live chip. Renders nothing for rider events. */
export function OfficialEventBadge({ event, testID }: { event: RedEvent; testID?: string }) {
  if (!isOfficialEvent(event)) return null;
  return (
    // Wraps on narrow phones; the chip shrinks so long translated labels wrap inside it.
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space['2'], maxWidth: '100%' }}>
      <Logo wordmark={false} label="MotoTrack" />
      <View style={{ flexShrink: 1, maxWidth: '100%' }}><Chip small variant="live" label="Official MotoTrack event" /></View>
    </View>
  );
}

/** Public host line. Official events name MotoTrack only and never link a personal profile. */
export function EventHostLine({ event, prefix, testID }: { event: RedEvent; prefix: string; testID?: string }) {
  const rideType = prefix;
  const host = event.organizer_name;
  // Whole-sentence templates so translators can reorder the ride type and host.
  return <Text style={s.hint} testID={testID} numberOfLines={2}>
    {isOfficialEvent(event) ? `${rideType} · Hosted by MotoTrack` : host ? `${rideType} · hosted by ${host}` : `${rideType} · hosted by a rider`}
  </Text>;
}

/** Official ownership is decided by the server's can_manage; rider events keep creator ownership. */
export function canManageEvent(event: RedEvent, uid: string | null | undefined) {
  if (event.is_official) return event.can_manage === true;
  return !!uid && uid === event.created_by_id;
}

/** Official card accent: the existing orange action role on the standard Panel border. Ordinary cards get nothing. */
export const officialPanelStyle = (event: RedEvent) => (isOfficialEvent(event) ? { borderColor: C.orange } : null);
