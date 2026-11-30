import React, { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { getEventAreas, type EventArea } from '@workspace/api-client-react';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { space } from '@workspace/mototrack-ui/components/native/theme';
import { currentEventArea } from '@/lib/event-location';
import { useRedline } from '@/lib/data';

/** Approximate city/current-area centering never confirms an exact meeting pin. */
export function EventCityAreaField({ value, onSelect, disabled = false }: {
  value: EventArea | null; onSelect: (area: EventArea, source: 'current' | 'search') => void | Promise<void>; disabled?: boolean;
}) {
  const { uid } = useRedline();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EventArea[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setSettings(false);
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not select an area. Try again.'); setSettings(!!(e as { settingsAvailable?: boolean })?.settingsAvailable); }
    finally { setBusy(false); }
  };
  const select = async (area: EventArea, source: 'current' | 'search') => {
    await onSelect(area, source); setResults([]); setQuery('');
  };
  return <View style={{ gap: space['3'] }}>
    <Caps>Event area</Caps>
    {value ? <Body>{value.label}</Body> : <Body muted>Choose an approximate city area. Location permission is optional.</Body>}
    <Field label="Find a city" placeholder="City name, optionally country" value={query} onChangeText={text => { setQuery(text); setResults([]); }}
      editable={!busy && !disabled} autoCorrect={false} testID="event-area-query" />
    <Button label="Find city" variant="outline" size="sm" icon="search" disabled={disabled || busy || query.trim().length < 2}
      onPress={() => { void act(async () => {
        const response = await getEventAreas({ query: query.trim() }, { signal: AbortSignal.timeout(10000) });
        setResults(response.items);
        if (!response.items.length) setError('No city found. Try a nearby larger city, or choose a point on the map.');
      }); }} testID="event-area-search" />
    {results.map(area => <Button key={`${area.lat}:${area.lng}`} label={area.label} variant="ghost" size="sm" disabled={disabled || busy}
      onPress={() => { void act(() => select(area, 'search')); }} />)}
    <Button label="Use current area" icon="map-pin" variant="soft" size="sm" loading={busy} disabled={disabled || busy}
      onPress={() => { void act(async () => { await select(await currentEventArea(true, uid), 'current'); }); }} testID="event-area-current" />
    {error ? <Message text={error} /> : null}
    {settings && Platform.OS !== 'web' ? <Button label="Open Settings" variant="ghost" size="sm"
      onPress={() => { void act(async () => { await Linking.openSettings(); }); }} /> : null}
  </View>;
}
