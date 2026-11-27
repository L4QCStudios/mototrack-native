import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { PhotoField, Sheet } from '@/components/Sheet';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Chip, ChipSelect } from '@workspace/mototrack-ui/components/native/chip';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Caps } from '@workspace/mototrack-ui/components/native/typography';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { traceFromName } from '@/lib/geo';
import { BIKE_TYPES, DIFFICULTIES, PACES, RIDE_TYPES, type Motorcycle } from '@/lib/types';
import { space } from '@workspace/mototrack-ui/components/native/theme';

export function BikeForm({ open, onClose, bike }: { open: boolean; onClose: () => void; bike: Motorcycle | null }) {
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
    if (f.year) payload.year = Number(f.year);
    if (f.engine_cc) payload.engine_cc = Number(f.engine_cc);
    try {
      if (bike) await update('Motorcycle', bike.id, payload);
      else await create('Motorcycle', { ...payload, oil_change_mi: 0, tire_change_mi: 0, is_primary: st.myBikes.length === 0 });
      success(); onClose();
    } catch (e) { setErr(errMsg(e, 'Could not save the bike.')); warn(); } finally { setBusy(false); }
  };
  const set = (k2: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k2]: v }));
  return (
    <Sheet open={open} onClose={onClose} title={bike ? 'Edit motorcycle' : 'Add motorcycle'} eyebrow="Garage">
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
      <Button label={busy ? 'Saving…' : 'Save bike'} icon="check" size="lg" onPress={save} loading={busy} testID="bike-save" />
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
  const blank = { title: '', date: '', time: '', start: '', end: '', timezone: tz, location: '', region: '', ride_type: 'Twisties', pace: 'Relaxed', invite: [] as string[], description: '', cover: [] as string[] };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    if (!f.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(f.date.trim())) { setErr('Give the ride a title and a date.'); warn(); return; }
    const hm = /^([01]?\d|2[0-3]):([0-5]\d)$/;
    if ((f.start.trim() && !hm.test(f.start.trim())) || (f.end.trim() && !hm.test(f.end.trim()))) { setErr('Use 24-hour times like 08:30 and 13:00 for the ride window.'); warn(); return; }
    const at = (v: string) => { if (!v.trim()) return null; const d = new Date(f.date.trim() + 'T' + v.trim().padStart(5, '0') + ':00'); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
    const starts_at = at(f.start); const ends_at = at(f.end);
    if (starts_at && ends_at && ends_at <= starts_at) { setErr('The ride window must end after it starts.'); warn(); return; }
    setBusy(true); setErr(null);
    try {
      await create('Event', {
        starts_at, ends_at, timezone: f.timezone.trim() || tz, cover_url: f.cover[0] ?? null,
        title: f.title.trim(), description: f.description.trim(), event_date: f.date.trim(), meet_time: f.time.trim(),
        meet_location: f.location.trim(), region: f.region.trim(), ride_type: f.ride_type, pace: f.pace, invite_types: f.invite,
        organizer_id: '', organizer_name: st.me?.display_name ?? 'Rider',
      });
      success(); setF(blank); onClose();
    } catch (e) { setErr(errMsg(e, 'Could not create the event.')); warn(); } finally { setBusy(false); }
  };
  const quick = [0, 1, 2, 5, 6, 7].map((d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10));
  return (
    <Sheet open={open} onClose={onClose} title="Plan a group ride" eyebrow="Ride calendar">
      <Field label="Title" value={f.title} onChangeText={set('title')} placeholder="Sunrise coffee loop" testID="event-title" />
      <Field label="Date" value={f.date} onChangeText={set('date')} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" testID="event-date" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
        {quick.map((d) => <Chip key={d} small label={d.slice(5)} active={f.date === d} onPress={() => set('date')(d)} />)}
      </View>
      <Field label="Meet time" value={f.time} onChangeText={set('time')} placeholder="8:30 AM" />
      <View style={{ flexDirection: 'row', gap: space['3'] }}>
        <View style={{ flex: 1 }}><Field label="Ride starts" value={f.start} onChangeText={set('start')} placeholder="08:30" keyboardType="numbers-and-punctuation" testID="event-start" /></View>
        <View style={{ flex: 1 }}><Field label="Ride ends" value={f.end} onChangeText={set('end')} placeholder="13:00" keyboardType="numbers-and-punctuation" testID="event-end" /></View>
      </View>
      <Field label="Time zone" value={f.timezone} onChangeText={set('timezone')} autoCapitalize="none" hint="Rides recorded in this window are suggested to riders who RSVP." />
      <Field label="Meet location" value={f.location} onChangeText={set('location')} placeholder="Corner coffee, Golden" />
      <Field label="Region" value={f.region} onChangeText={set('region')} placeholder="Front Range, CO" />
      <ChipSelect label="Ride type" options={RIDE_TYPES} value={f.ride_type as (typeof RIDE_TYPES)[number]} onChange={set('ride_type')} />
      <ChipSelect label="Pace" options={PACES} value={f.pace as (typeof PACES)[number]} onChange={set('pace')} />
      <View style={{ gap: space['2'] }}>
        <Caps>Bike types invited</Caps>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
          {BIKE_TYPES.map((b) => <Chip key={b} label={b} active={f.invite.includes(b)} onPress={() => setF((p) => ({ ...p, invite: p.invite.includes(b) ? p.invite.filter((x) => x !== b) : [...p.invite, b] }))} />)}
        </View>
      </View>
      <Field label="Description" value={f.description} onChangeText={set('description')} multiline placeholder="Route, stops, what to bring" />
      <PhotoField label="Cover image (optional)" value={f.cover} onChange={(u) => setF((p) => ({ ...p, cover: u }))} onError={setErr} />
      <Caps>After posting, open the event to share its invite link with riders.</Caps>
      <Message text={err} />
      <Button label={busy ? 'Saving…' : 'Post ride'} icon="calendar" size="lg" onPress={save} loading={busy} testID="event-save" />
    </Sheet>
  );
}
