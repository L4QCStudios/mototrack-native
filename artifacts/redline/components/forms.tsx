import { numberInput } from '@/lib/localization/runtime';
import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { PhotoField, Sheet } from '@/components/Sheet';
import type { EventArea } from '@workspace/api-client-react';
import { EventMeetingPointField } from '@/components/EventMeetingPointField';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { CommunityScreeningNotice } from '@/components/community';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Chip, ChipSelect } from '@workspace/mototrack-ui/components/native/chip';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { traceFromName } from '@/lib/geo';
import { eventWindowFromForm, suggestedEventDates } from '@/lib/event-time';
import { eventFieldErrors, type EventFieldErrors } from '@/lib/event-form';
import { BIKE_TYPES, DEFAULT_RIDE_TYPE, DIFFICULTIES, PACES, RIDE_TYPES, type Motorcycle } from '@/lib/types';
import { space } from '@workspace/mototrack-ui/components/native/theme';

export function BikeForm({ open, onClose, bike, willLock = false }: { open: boolean; onClose: () => void; bike: Motorcycle | null; willLock?: boolean }) {
  const st = useRedline();
  const { create, update } = useWrite();
  const [f, setF] = useState(() => init(bike));
  const [key, setKey] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const k = open ? (bike?.id ?? 'new') : null;
  if (k !== key) { setKey(k); if (k) { setF(init(bike)); setErr(null); } }
  function init(b: Motorcycle | null) {
    return { nickname: b?.nickname ?? '', make: b?.make ?? '', model: b?.model ?? '', year: b?.year ? String(b.year) : '',
      engine_cc: b?.engine_cc ? String(b.engine_cc) : '', bike_type: (b?.bike_type ?? 'Naked') as string, notes: b?.notes ?? '', photo: b?.photo_url ? [b.photo_url] : [] as string[] };
  }
  const save = async () => {
    if (!f.nickname.trim() || !f.make.trim() || !f.model.trim()) { setErr('Nickname, make and model are required.'); warn(); return; }
    setBusy(true); setErr(null);
    const payload: Record<string, unknown> = {
      nickname: f.nickname.trim(), make: f.make.trim(), model: f.model.trim(), bike_type: f.bike_type, notes: f.notes.trim(),
      photo_url: f.photo[0] ?? '',
    };
    if (f.year) payload.year = numberInput(f.year);
    if (f.engine_cc) payload.engine_cc = numberInput(f.engine_cc);
    try {
      if (bike) await update('Motorcycle', bike.id, payload);
      else await create('Motorcycle', { ...payload, oil_change_mi: 0, tire_change_mi: 0, is_primary: st.myBikes.length === 0 });
      success(); onClose();
    } catch (e) { setErr(errMsg(e, 'Could not save the bike.')); warn(); } finally { setBusy(false); }
  };
  const set = (k2: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k2]: v }));
  return (
    <Sheet open={open} onClose={onClose} title={bike ? 'Edit motorcycle' : 'Add motorcycle'} eyebrow="Garage">
      <CommunityScreeningNotice privateOption={false} />
      <Message tone="warn" text={!bike && willLock ? 'This bike will be saved as a locked Garage card. Your current free bike stays usable. Pro unlocks the extra bike’s details and features.' : null} />
      <Field label="Nickname" value={f.nickname} onChangeText={set('nickname')} placeholder="Night Owl" testID="bike-nickname" />
      <View style={{ flexDirection: 'row', gap: space['3'] }}>
        <View style={{ flex: 1 }}><Field label="Make" value={f.make} onChangeText={set('make')} placeholder="Triumph" testID="bike-make" /></View>
        <View style={{ flex: 1 }}><Field label="Model" value={f.model} onChangeText={set('model')} placeholder="Street Triple" testID="bike-model" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: space['3'] }}>
        <View style={{ flex: 1 }}><Field label="Year" value={f.year} onChangeText={set('year')} keyboardType="number-pad" placeholder="2021" /></View>
        <View style={{ flex: 1 }}><Field label="Engine (cc)" value={f.engine_cc} onChangeText={set('engine_cc')} keyboardType="number-pad" placeholder="765" /></View>
      </View>
      <ChipSelect label="Bike type" options={BIKE_TYPES} value={f.bike_type as (typeof BIKE_TYPES)[number]} onChange={set('bike_type')} />
      <Field label="Notes" value={f.notes} onChangeText={set('notes')} multiline placeholder="Mods, quirks, the good stuff" />
      <PhotoField value={f.photo} onChange={(u) => setF((p) => ({ ...p, photo: u }))} onError={setErr} />
      <Message text={err} />
      <Button label={busy ? 'Saving…' : !bike && willLock ? 'Save locked bike' : 'Save bike'} icon="check" size="lg" onPress={save} loading={busy} testID="bike-save" />
    </Sheet>
  );
}

export function RoadForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const st = useRedline();
  const { create } = useWrite();
  const blank = { name: '', region: '', distance: '', difficulty: 'Moderate', season: 'May – October', description: '', tags: '', photo: [] as string[] };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    if (!f.name.trim() || !f.region.trim()) { setErr('A road needs a name and a region.'); warn(); return; }
    setBusy(true); setErr(null);
    try {
      const r = await create<{ id: string }>('Road', {
        name: f.name.trim(), region: f.region.trim(), distance_mi: f.distance ? Number(f.distance) : 0, difficulty: f.difficulty,
        best_season: f.season.trim(), description: f.description.trim(),
        tags: f.tags.split(',').map((x) => x.trim()).filter(Boolean), photo_url: f.photo[0] ?? '',
        trace: traceFromName(f.name.trim()), added_by_name: st.me?.display_name ?? 'Rider', rating_sum: 0, rating_count: 0,
      });
      success(); setF(blank); onClose();
      if (r?.id) router.push({ pathname: '/roads/[roadId]', params: { roadId: r.id } });
    } catch (e) { setErr(errMsg(e, 'Could not add the road.')); warn(); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Share a road" eyebrow="Road library">
      <Field label="Road name" value={f.name} onChangeText={set('name')} placeholder="Peak to Peak Highway" testID="road-name" />
      <Field label="Region" value={f.region} onChangeText={set('region')} placeholder="Front Range, CO" testID="road-region" />
      <Field label="Distance (mi)" value={f.distance} onChangeText={set('distance')} keyboardType="decimal-pad" placeholder="55" />
      <ChipSelect label="Difficulty" options={DIFFICULTIES} value={f.difficulty as (typeof DIFFICULTIES)[number]} onChange={set('difficulty')} />
      <Field label="Best season" value={f.season} onChangeText={set('season')} />
      <Field label="Why ride it" value={f.description} onChangeText={set('description')} multiline placeholder="Sweepers, views, the bakery at the top" />
      <Field label="Tags" value={f.tags} onChangeText={set('tags')} placeholder="sweepers, mountain, scenic" hint="Comma separated" />
      <PhotoField value={f.photo} onChange={(u) => setF((p) => ({ ...p, photo: u }))} onError={setErr} />
      <Message text={err} />
      <Button label={busy ? 'Saving…' : 'Share road'} icon="share-2" size="lg" onPress={save} loading={busy} testID="road-save" />
    </Sheet>
  );
}

export function EventForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const st = useRedline();
  const { create } = useWrite();
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
  const uid = st.uid ?? null;
  // Server-owned capability; only the identified owner account ever holds it.
  const canOfficial = !!uid && st.user?.id === uid && st.user?.can_publish_official_events === true;
  // A draft belongs to the account that started it (owner), including the publisher choice.
  const blank = { owner: uid, official: false, title: '', date: '', time: '', start: '', end: '', timezone: tz, location: '', region: '', area: null as EventArea | null, ride_type: DEFAULT_RIDE_TYPE as string, pace: 'Relaxed', invite: [] as string[], description: '', cover: [] as string[] };
  const [f, setF] = useState(blank);
  // Native text events can precede the next render; save the latest received
  // draft, not a callback's older render snapshot.
  const latest = useRef(f);
  const saving = useRef(false);
  // Authority read at submit time, not from an older render's closure.
  const authority = useRef({ uid, canOfficial });
  authority.current = { uid, canOfficial };
  const [fields, setFields] = useState<EventFieldErrors>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Account switch: discard the previous account's draft so nothing carries over.
  if (f.owner !== uid && !saving.current) { latest.current = blank; setF(blank); setFields({}); setErr(null); }
  const change = (patch: Partial<typeof f>) => {
    if (saving.current) return;
    latest.current = { ...latest.current, ...patch };
    setF(latest.current);
    setFields(previous => ({ ...previous, ...('title' in patch ? { title: undefined } : {}), ...('date' in patch ? { date: undefined } : {}) }));
    setErr(null);
  };
  const set = (k: keyof typeof f) => (v: string) => change({ [k]: v });
  const save = async () => {
    if (saving.current) return;
    const draft = latest.current;
    const errors = eventFieldErrors(draft.title, draft.date, draft.timezone.trim() || tz);
    setFields(errors); setErr(null);
    if (Object.keys(errors).length) { warn(); return; }
    let window: ReturnType<typeof eventWindowFromForm>;
    try { window = eventWindowFromForm(draft.date, draft.start, draft.end, draft.timezone.trim() || tz); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Check the event date, times and time zone.'); warn(); return; }
    if (!draft.area) { setErr('Confirm a meeting point on the map before saving.'); warn(); return; }
    const who = authority.current;
    if (!who.uid || draft.owner !== who.uid) { latest.current = blank; setF(blank); setErr('You switched accounts. Start the event again.'); warn(); return; }
    if (draft.official && !who.canOfficial) { change({ official: false }); setErr('This account can no longer publish official MotoTrack events. Choose personal to post it as yourself.'); warn(); return; }
    const official = draft.official && who.canOfficial;
    saving.current = true;
    setBusy(true); setErr(null);
    try {
      await create('Event', {
        ...window, cover_url: draft.cover[0] ?? null,
        location_lat: draft.area.lat, location_lng: draft.area.lng,
        title: draft.title.trim(), description: draft.description.trim(), event_date: draft.date.trim(), meet_time: draft.time.trim(),
        meet_location: draft.location.trim(), region: draft.region.trim(), ride_type: draft.ride_type, pace: draft.pace, invite_types: draft.invite,
        organizer_id: '', organizer_name: official ? 'MotoTrack' : st.me?.display_name ?? 'Rider',
        ...(official ? { is_official: true } : {}),
      });
      latest.current = blank; setF(blank); setFields({});
      success(); onClose();
    } catch (e) { setErr(errMsg(e, 'Could not create the event.')); warn(); }
    finally { saving.current = false; setBusy(false); }
  };
  let quick: string[] = [];
  try { quick = suggestedEventDates(f.timezone.trim() || tz); } catch { /* Invalid zones are explained on Save; never guess another zone. */ }
  const dateWarning = /^\d{4}-\d{2}-\d{2}$/.test(f.date.trim()) ? eventFieldErrors(f.title, f.date, f.timezone.trim() || tz).date : undefined;
  return (
    <Sheet open={open} onClose={() => { if (!saving.current) onClose(); }} title="Plan a group ride" eyebrow="Ride calendar">
      <View pointerEvents={busy ? 'none' : 'auto'} style={{ gap: space['4'] }}>
      {canOfficial ? <View style={{ gap: space['2'] }} testID="event-publisher">
        <Caps>Publish as</Caps>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
          <Chip label="Personal" active={!f.official} disabled={busy} testID="event-publisher-personal" onPress={() => change({ official: false })} />
          <Chip label="Official MotoTrack event" active={f.official} disabled={busy} testID="event-publisher-official" onPress={() => change({ official: true })} />
        </View>
        <Body muted>{f.official ? 'Shown publicly as hosted by MotoTrack with the official label. Your personal profile is not shown. The publisher cannot be changed after posting.' : 'Shown as hosted by you, like any rider event.'}</Body>
      </View> : null}
      <Field label="Title" value={f.title} onChangeText={set('title')} editable={!busy} maxLength={500} error={fields.title} placeholder="Sunrise coffee loop" testID="event-title" />
      <Field label="Ride date (YYYY-MM-DD)" value={f.date} onChangeText={set('date')} editable={!busy} error={dateWarning ?? fields.date} placeholder="YYYY-MM-DD" hint="Year-month-day, for example 2027-06-01. Suggestions use the time zone below." autoCorrect={false} autoCapitalize="none" keyboardType="numbers-and-punctuation" testID="event-date" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
        {quick.map((d) => <Chip key={d} small label={d} testID={'event-date-' + d} disabled={busy} active={f.date.trim() === d} onPress={() => set('date')(d)} />)}
      </View>
      <Field label="Meet time" value={f.time} onChangeText={set('time')} editable={!busy} placeholder="8:30 AM" />
      <View style={{ flexDirection: 'row', gap: space['3'] }}>
        <View style={{ flex: 1 }}><Field label="Ride starts" value={f.start} onChangeText={set('start')} editable={!busy} placeholder="08:30" keyboardType="numbers-and-punctuation" testID="event-start" /></View>
        <View style={{ flex: 1 }}><Field label="Ride ends" value={f.end} onChangeText={set('end')} editable={!busy} placeholder="13:00" keyboardType="numbers-and-punctuation" testID="event-end" /></View>
      </View>
      <Body muted>Add both ride times to make verified event-leadership credit available after the event finishes.</Body>
      <EventMeetingPointField active={open} value={f.area} disabled={busy} onPendingChange={() => change({ area: null })}
        onSelect={area => change({ area, region: area.label, timezone: area.timezone })} />
      <Field label="Time zone" value={f.timezone} onChangeText={set('timezone')} editable={!busy} testID="event-timezone" autoCapitalize="none" autoCorrect={false} hint="Suggested from the selected area. Confirm this is the meeting area's IANA zone. Ride times use this zone." />
      <Field label="Meeting notes (optional)" value={f.location} onChangeText={set('location')} editable={!busy} placeholder="Corner coffee, Golden" />
      <Field label="Region" value={f.region} onChangeText={set('region')} editable={!busy} placeholder="Front Range, CO" />
      <View style={{ gap: space['2'] }}>
        <Caps>Ride type</Caps>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
          {RIDE_TYPES.map(r => <Chip key={r} label={r} active={f.ride_type === r} disabled={busy} testID={'event-type-' + r} onPress={() => set('ride_type')(r)} />)}
        </View>
      </View>
      <ChipSelect label="Pace" options={PACES} value={f.pace as (typeof PACES)[number]} onChange={set('pace')} />
      <View style={{ gap: space['2'] }}>
        <Caps>Bike types invited</Caps>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
          {BIKE_TYPES.map((b) => <Chip key={b} label={b} disabled={busy} active={f.invite.includes(b)} onPress={() => change({ invite: latest.current.invite.includes(b) ? latest.current.invite.filter((x) => x !== b) : [...latest.current.invite, b] })} />)}
        </View>
      </View>
      <Field label="Description" value={f.description} onChangeText={set('description')} editable={!busy} multiline placeholder="Route, stops, what to bring" />
      <PhotoField label="Cover image (optional)" value={f.cover} onChange={(u) => change({ cover: u })} onError={setErr} />
      <Caps>After posting, open the event to share its invite link with riders.</Caps>
      <CommunityScreeningNotice privateOption={false} testID="event-screening-notice" />
      <Message text={err ?? fields.title ?? fields.date} />
      <Button label={busy ? 'Saving…' : f.official && canOfficial ? 'Post official event' : 'Post ride'} icon="calendar" size="lg" onPress={save} loading={busy} testID="event-save" />
      </View>
    </Sheet>
  );
}
