import React, { useState } from 'react';
import { View } from 'react-native';
import type { EventArea } from '@workspace/api-client-react';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { space } from '@workspace/mototrack-ui/components/native/theme';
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
