import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { getEventAreas, type EventArea } from '@workspace/api-client-react';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Body, Caps, Mono } from '@workspace/mototrack-ui/components/native/typography';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { space } from '@workspace/mototrack-ui/components/native/theme';
import { useRedline } from '@/lib/data';
import { currentEventArea } from '@/lib/event-location';
import { numberInput } from '@/lib/localization/runtime';
import { EventCityAreaField } from './EventCityAreaField';
import { EventMeetingMap, type MeetingPoint } from './event-meeting-map';

const world: EventArea = { lat: 20, lng: 0, label: 'World', timezone: 'UTC' };

export function EventMeetingPointField({ value, onSelect, onPendingChange, disabled = false, active = true, scheduleTimezone }: {
  value: EventArea | null; onSelect: (area: EventArea) => void | Promise<void>; onPendingChange?: () => void; disabled?: boolean; active?: boolean;
  scheduleTimezone?: string;
}) {
  const { uid } = useRedline();
  const [center, setCenter] = useState<EventArea | null>(value);
  const [point, setPoint] = useState<MeetingPoint | null>(null);
  const [suggestion, setSuggestion] = useState<EventArea | null>(null);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const coordinateDraft = useRef({ lat: '', lng: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [browse, setBrowse] = useState(false);
  const revision = useRef(0);
  const working = useRef(false);
  useEffect(() => () => { revision.current++; }, [active, uid]);
  const pick = (next: MeetingPoint) => {
    if (working.current || disabled) return;
    revision.current++;
    onPendingChange?.();
    coordinateDraft.current = { lat: String(next.lat), lng: String(next.lng) };
    setPoint(next); setSuggestion(null); setLat(String(next.lat)); setLng(String(next.lng)); setError(null);
  };
  // One foreground, balanced fix only; the helper reuses active recording GPS.
  useEffect(() => {
    if (!active || value) return;
    let live = true;
    const turn = ++revision.current;
    void currentEventArea(false, uid).then(area => {
      if (live && revision.current === turn) setCenter(area);
    }).catch(() => { /* City centering and the explicit permission button remain available. */ });
    return () => { live = false; revision.current++; };
  }, [active, uid]);
  const locate = async () => {
    const turn = ++revision.current;
    setBusy(true); setError(null); setSettings(false);
    try {
      const area = await currentEventArea(true, uid);
      if (turn === revision.current) {
        onPendingChange?.(); setCenter(area); setPoint(null); setSuggestion(null); setLat(''); setLng('');
        coordinateDraft.current = { lat: '', lng: '' };
      }
    } catch (e) {
      if (turn === revision.current) {
        setError(e instanceof Error ? e.message : 'Could not select an area. Try again.');
        setSettings(!!(e as { settingsAvailable?: boolean })?.settingsAvailable);
      }
    } finally { if (turn === revision.current) setBusy(false); }
  };
  const confirm = async () => {
    if (working.current || disabled) return;
    const chosen = point;
    if (!chosen || !Number.isFinite(chosen.lat) || !Number.isFinite(chosen.lng) ||
      Math.abs(chosen.lat) > 90 || Math.abs(chosen.lng) > 180) {
      setError('Confirm a meeting point on the map before saving.'); return;
    }
    working.current = true; setBusy(true); setError(null);
    const turn = ++revision.current;
    try {
      if (suggestion && suggestion.lat === chosen.lat && suggestion.lng === chosen.lng) {
        await onSelect(suggestion);
      } else {
        const result = await getEventAreas(chosen, { signal: AbortSignal.timeout(10000) });
        if (revision.current !== turn || !result.items[0]) throw new Error('Could not select an area. Try again.');
        setSuggestion(result.items[0]);
      }
    } catch (e) { if (turn === revision.current) setError(e instanceof Error ? e.message : 'Could not select an area. Try again.'); }
    finally { working.current = false; if (turn === revision.current) setBusy(false); }
  };
  const coordinates = (key: 'lat' | 'lng', text: string) => {
    coordinateDraft.current = { ...coordinateDraft.current, [key]: text };
    const { lat: nextLat, lng: nextLng } = coordinateDraft.current;
    revision.current++;
    onPendingChange?.();
    setLat(nextLat); setLng(nextLng); setSuggestion(null); setError(null);
    const next = { lat: numberInput(nextLat), lng: numberInput(nextLng) };
    setPoint(nextLat.trim() && nextLng.trim() && Number.isFinite(next.lat) && Number.isFinite(next.lng) &&
      Math.abs(next.lat) <= 90 && Math.abs(next.lng) <= 180 ? next : null);
  };
  return <View style={{ gap: space['3'] }}>
    <Caps>Event area</Caps>
    <Body muted>Tap the map to select the public meeting point, then confirm. Typed notes do not set the location.</Body>
    {value ? <><Body>{value.label}</Body><Mono>{value.lat.toFixed(5) + ', ' + value.lng.toFixed(5)}</Mono>
      <Body muted>{'Meeting point time zone: ' + value.timezone}</Body></> : null}
    {active ? <EventMeetingMap center={center ?? world} overview={!center} point={point ?? value} disabled={disabled || busy} onPick={pick} /> : null}
    <Button label="Use my location" icon="crosshair" size="sm" variant="outline" loading={busy}
      disabled={disabled || busy} onPress={() => { void locate(); }} testID="meeting-point-current" />
    <Button label="Find a city" icon="search" size="sm" variant="ghost" disabled={disabled || busy}
      onPress={() => setBrowse(!browse)} testID="meeting-point-browse" />
    {browse || !center ? <EventCityAreaField value={center} disabled={disabled || busy} onSelect={area => {
      revision.current++; onPendingChange?.(); setCenter(area); setPoint(null); setSuggestion(null); setLat(''); setLng(''); setBrowse(false);
      coordinateDraft.current = { lat: '', lng: '' };
    }} /> : null}
    <View style={{ flexDirection: 'row', gap: space['3'] }}>
      <View style={{ flex: 1 }}><Field label="Latitude" value={lat} onChangeText={text => coordinates('lat', text)}
        editable={!disabled && !busy} keyboardType="numbers-and-punctuation" testID="meeting-point-lat" /></View>
      <View style={{ flex: 1 }}><Field label="Longitude" value={lng} onChangeText={text => coordinates('lng', text)}
        editable={!disabled && !busy} keyboardType="numbers-and-punctuation" testID="meeting-point-lng" /></View>
    </View>
    <Button label="Show coordinates on map" variant="ghost" size="sm" disabled={disabled || busy || !point}
      onPress={() => { if (point) { revision.current++; setCenter({ ...point, label: 'Meeting point', timezone: '' }); } }}
      testID="meeting-point-center" />
    {suggestion ? <View style={{ gap: space['2'] }} testID="meeting-point-preview">
      <Mono>{suggestion.lat.toFixed(5) + ', ' + suggestion.lng.toFixed(5)}</Mono>
      <Body>{'Suggested time zone: ' + suggestion.timezone}</Body>
      <Body muted>{scheduleTimezone
        ? 'The existing schedule stays in ' + scheduleTimezone + '. Changing the meeting point will not change its date or times.'
        : 'Confirm this public meeting point. For a new event, review its time zone and ride times before posting.'}</Body>
    </View> : null}
    <Button label={suggestion ? 'Use this meeting point' : 'Check meeting point'} icon="map-pin" disabled={disabled || busy || !point} loading={busy}
      onPress={() => { void confirm(); }} testID="meeting-point-confirm" />
    {error ? <Message text={error} /> : null}
    {settings && Platform.OS !== 'web' ? <Button label="Open Settings" variant="ghost" size="sm"
      onPress={() => { void Linking.openSettings().catch(() => setError('Could not select an area. Try again.')); }} /> : null}
  </View>;
}
