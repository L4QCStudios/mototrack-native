import React from 'react';
import { Platform, View } from 'react-native';
import MapView, { Marker, PROVIDER_DEFAULT, PROVIDER_GOOGLE } from 'react-native-maps';
import type { EventArea } from '@workspace/api-client-react';
import { C, M, radii } from '@workspace/mototrack-ui/components/native/theme';

export type MeetingPoint = { lat: number; lng: number };
export function EventMeetingMap({ center, point, onPick, disabled, overview = false }: {
  center: EventArea; point: MeetingPoint | null; onPick: (point: MeetingPoint) => void; disabled?: boolean;
  overview?: boolean;
}) {
  const pick = (event: { nativeEvent: { coordinate: { latitude: number; longitude: number } } }) => {
    if (!disabled) onPick({ lat: event.nativeEvent.coordinate.latitude, lng: event.nativeEvent.coordinate.longitude });
  };
  return <View style={{ height: M.mapHeight, borderRadius: radii.card, overflow: 'hidden', borderWidth: M.border, borderColor: C.border }}>
    <MapView key={center.lat + ':' + center.lng + ':' + overview} style={{ flex: 1 }}
      provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
      userInterfaceStyle="dark" showsUserLocation={false} showsPointsOfInterests={false} toolbarEnabled={false}
      rotateEnabled={false} pitchEnabled={false} scrollEnabled={!disabled} zoomEnabled={!disabled}
      initialRegion={{ latitude: center.lat, longitude: center.lng, latitudeDelta: overview ? 120 : 0.05, longitudeDelta: overview ? 120 : 0.05 }}
      onPress={pick} onLongPress={pick}>
      {point ? <Marker coordinate={{ latitude: point.lat, longitude: point.lng }} pinColor={C.orange} accessibilityLabel="Event area" /> : null}
    </MapView>
  </View>;
}
