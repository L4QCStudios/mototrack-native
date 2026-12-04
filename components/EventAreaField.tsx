import React, { useState } from 'react';
import { View } from 'react-native';
import type { EventArea } from '@/lib/api-client-react';
import { Button } from '@/lib/mototrack-ui/src/components/native/button';
import { space } from '@/lib/mototrack-ui/src/components/native/theme';
import { EventMeetingPointField } from './EventMeetingPointField';
import { EventCityAreaField } from './EventCityAreaField';

export function EventAreaField({ value, onSelect, disabled = false }: {
  value: EventArea | null; onSelect: (area: EventArea, source: 'current' | 'search' | 'map') => void | Promise<void>; disabled?: boolean;
}) {
  const [mapOpen, setMapOpen] = useState(false);
  return <View style={{ gap: space['3'] }}>
    <Button label={mapOpen ? 'Choose a city instead' : 'Choose on map'} icon="map-pin" variant="outline" size="sm"
      disabled={disabled} onPress={() => setMapOpen(!mapOpen)} testID="event-area-map" />
    {mapOpen ? <EventMeetingPointField value={value} disabled={disabled} onSelect={async area => {
      await onSelect(area, 'map'); setMapOpen(false);
    }} /> : <EventCityAreaField value={value} onSelect={onSelect} disabled={disabled} />}
  </View>;
}
