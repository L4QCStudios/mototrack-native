import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { VisibilityPicker } from '@/components/rides';
import { PhotoField } from '@/components/Sheet';
import {
  Body, Button, Caps, Chip, Field, Message, Mono, NeonTrace, Panel, ScreenTop, SignInCTA, StatBlock, TelemetryDial, s, success, tick, warn,
} from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useRideRecorder } from '@/hooks/useRideRecorder';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { rideLimitUsage, useUsage } from '@/lib/usage';
import { clock, fmtNum, normalizeTrace, todayISO } from '@/lib/geo';
import { RIDE_TYPES, type Visibility } from '@/lib/types';

const newKey = () => 'rec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);

const C = colors.dark;
const SHORT_MSG = "Ride too short - not counted. Rides under 0.5 miles don't use a free ride.";

export default function Record() {
  const t = useColors();
  const st = useRedline();
  const rec = useRideRecorder();
  const { create } = useWrite();
  const params = useLocalSearchParams<{ roadId?: string; roadName?: string }>();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<string>('Twisties');
  const [bikeSel, setBike] = useState<string | null>(null);
  const [roadSel, setRoad] = useState<string | null>(null);
  const [weather, setWeather] = useState('Clear');
  const [cond, setCond] = useState('Dry');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [visibility, setVisibility] = useState<Visibility>('crew');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const savingRef = useRef(false);
  const keyRef = useRef<string>(newKey());
  const usage = useUsage();
  const startLatch = useRef(false);
  const [startErr, setStartErr] = useState<string | null>(null);
  const [shortMsg, setShortMsg] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState(false);
  const setPhaseRef = useRef(usage.setRecPhase);
  setPhaseRef.current = usage.setRecPhase;
  useEffect(() => {
    setPhaseRef.current(rec.status === 'recording' || rec.status === 'paused' ? 'live' : rec.status === 'finished' ? 'finished' : 'idle');
  }, [rec.status]);
  useEffect(() => () => setPhaseRef.current('idle'), []);

  const primary = st.myBikes.find((b) => b.is_primary) ?? st.myBikes[0];
  const bikeId = bikeSel ?? primary?.id ?? '';
  const roadId = roadSel ?? params.roadId ?? '';
  const roads = st.roads.slice(0, 60);
  const label = rec.status === 'recording' ? 'Recording' : rec.status === 'paused' ? 'Paused' : rec.status === 'finished' ? 'Finished' : 'Standby';
  const started = rec.status !== 'idle' || rec.points.length > 0;
  const statusCol = rec.status === 'recording' ? C.destructive : rec.status === 'paused' ? C.warning : t.primary;

  if (!st.isLoading && !st.uid) {
    return (
      <View style={s.screen}>
        <ScreenTop brand />
        <View style={[s.content, { gap: 16 }]}>
          <View style={{ alignItems: 'center', opacity: 0.6 }}><TelemetryDial speed={0} /></View>
          <SignInCTA />
        </View>
      </View>
    );
  }

  const finished = rec.status === 'finished';
  const startRide = async () => {
    if (startLatch.current) return;
    startLatch.current = true; setStartErr(null); setShortMsg(null);
    try {
      const res = await usage.checkStart();
      if (res === 'ok') await rec.start();
      else if (res === 'blocked') router.push('/upgrade');
      else { setStartErr("Couldn't confirm your ride allowance. Check your connection and retry."); warn(); }
    } finally { startLatch.current = false; }
  };
  const finish = () => {
    const tooShort = rec.distance < 0.5 && rec.seconds < 60 && rec.points.length < 10;
    rec.stop();
    if (tooShort) { rec.reset(); keyRef.current = newKey(); setErr(null); setLimitHit(false); setShortMsg(SHORT_MSG); tick(); }
  };
  const discard = () => {
    if (savingRef.current) return;
    if (!confirmDiscard) { setConfirmDiscard(true); warn(); return; }
    setConfirmDiscard(false); rec.reset(); keyRef.current = newKey();
  };
  const save = async () => {
    if (savingRef.current || !finished) return;
    savingRef.current = true;
    setSaving(true); setErr(null); setLimitHit(false); setConfirmDiscard(false);
    const bike = st.myBikes.find((b) => b.id === bikeId);
    const road = st.roads.find((r) => r.id === roadId);
    const hours = rec.seconds / 3600;
    let r: { id?: string; discarded?: boolean; message?: string } | undefined;
    try {
      r = await create<{ id?: string; discarded?: boolean; message?: string }>('Ride', {
        title: title.trim() || type + ' ride',
        rider_name: st.me?.display_name ?? 'Rider',
        rider_avatar: st.me?.avatar_url ?? '',
        ride_date: todayISO(),
        ride_type: type,
        distance_mi: rec.distance,
        duration_min: rec.seconds / 60,
        avg_speed_mph: hours > 0 ? Math.round(rec.distance / hours) : 0,
        max_speed_mph: Math.round(rec.maxSpeed),
        motorcycle_id: bike?.id ?? '',
        motorcycle_label: bike ? bike.nickname + ' · ' + bike.make + ' ' + bike.model : '',
        road_id: road?.id ?? '',
        road_name: road?.name ?? params.roadName ?? '',
        weather, road_conditions: cond, notes: notes.trim(), photos,
        visibility, idempotency_key: keyRef.current,
        trace: normalizeTrace(rec.points),
        route_points: rec.points,
      });
    } catch (e) {
      const lim = rideLimitUsage(e);
      if (lim) { usage.setUsage(lim); setLimitHit(true); setErr(errMsg(e, 'You have reached this month\'s ride limit.') + ' Your GPS track and details are kept.'); }
      else setErr(errMsg(e, 'Could not save this ride.') + ' Your GPS track and details are kept, so you can retry.');
      warn(); savingRef.current = false; setSaving(false); return;
    }
    savingRef.current = false; setSaving(false);
    rec.reset(); keyRef.current = newKey(); setTitle(''); setNotes(''); setPhotos([]); setVisibility('crew');
    if (r?.discarded) { setShortMsg(r.message || SHORT_MSG); tick(); return; }
    success();
    if (r?.id) router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } });
    void usage.maybeInterstitial();
  };

  return (
    <View style={s.screen}>
      <ScreenTop brand right={<View style={[s.row, { gap: 6, borderWidth: 1, borderColor: statusCol, paddingHorizontal: 10, paddingVertical: 6 }]}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: statusCol }} />
        <Text style={[s.caps, { color: statusCol }]}>{label}</Text>
      </View>} />
      <KeyboardAwareScrollViewCompat contentContainerStyle={s.content} bottomOffset={30}>
        <Panel glow={rec.status === 'recording'} style={{ gap: 14 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Caps color={statusCol}>{label}</Caps>
            <Mono size={26}>{clock(rec.seconds)}</Mono>
          </View>
          <View style={{ alignItems: 'center' }}><TelemetryDial speed={rec.speed} live={rec.status === 'recording'} size={250} /></View>
          <NeonTrace points={normalizeTrace(rec.points)} height={160} live={rec.status === 'recording'} />
          <Text style={s.hint}>{rec.points.length} GPS points</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <StatBlock label="Distance" value={fmtNum(rec.distance, 2)} unit="MI" accent />
            <StatBlock label="Top" value={Math.round(rec.maxSpeed)} unit="MPH" />
            <StatBlock label="Points" value={rec.points.length} />
          </View>
          <Message text={rec.error} />
          {rec.status === 'idle' && <Button label={usage.checking ? 'Checking rides…' : 'Start ride'} icon="play" size="lg" loading={usage.checking} disabled={usage.checking} onPress={startRide} testID="rec-start" />}
          {rec.status === 'idle' && startErr ? <View style={{ gap: 8 }}><Message text={startErr} /><Button label="Retry" icon="refresh-cw" variant="outline" onPress={startRide} testID="rec-start-retry" /></View> : null}
          {shortMsg ? <Text style={[s.body, { color: t.primary }]} testID="rec-short">{shortMsg}</Text> : null}
          {rec.status === 'recording' && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Pause" icon="pause" variant="outline" size="lg" onPress={() => { tick(); rec.pause(); }} style={{ flex: 1 }} testID="rec-pause" />
              <Button label="Finish" icon="flag" size="lg" onPress={finish} style={{ flex: 1 }} testID="rec-finish" />
            </View>
          )}
          {rec.status === 'paused' && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Resume" icon="play" variant="soft" size="lg" onPress={rec.resume} style={{ flex: 1 }} testID="rec-resume" />
              <Button label="Finish" icon="flag" size="lg" onPress={finish} style={{ flex: 1 }} />
            </View>
          )}
          {rec.status === 'finished' && (
            <View style={{ gap: 8 }}>
              <Button label={confirmDiscard ? 'Tap again to discard' : 'Discard and reset'} icon="trash-2" variant="danger" size="lg" disabled={saving} onPress={discard} testID="rec-reset" />
              {confirmDiscard ? <Button label="Keep this ride" variant="outline" onPress={() => setConfirmDiscard(false)} /> : null}
            </View>
          )}
          <Text style={s.hint}>Keep the app open while you ride — recording uses foreground GPS only.</Text>
        </Panel>

        <Panel style={{ gap: 16 }}>
          <Caps style={{ color: C.foreground, fontSize: 12 }}>Ride details</Caps>
          <Field label="Title" value={title} onChangeText={setTitle} placeholder="Sunday canyon cruise" testID="ride-title" />
          <View style={{ gap: 8 }}>
            <Caps>Ride type</Caps>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{RIDE_TYPES.map((r) => <Chip key={r} label={r} active={type === r} onPress={() => setType(r)} />)}</View>
          </View>
          <View style={{ gap: 8 }}>
            <Caps>Motorcycle</Caps>
            {st.myBikes.length === 0 ? (
              <View style={[s.row, { justifyContent: 'space-between' }]}><Body muted>No bikes in garage</Body><Button size="sm" variant="outline" label="Add bike" onPress={() => router.navigate('/garage')} /></View>
            ) : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{st.myBikes.map((b) => <Chip key={b.id} label={b.nickname} active={bikeId === b.id} onPress={() => setBike(b.id)} />)}</View>}
          </View>
          <View style={{ gap: 8 }}>
            <Caps>Road</Caps>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="None" active={!roadId} onPress={() => setRoad('')} />
              {roads.map((r) => <Chip key={r.id} label={r.name} active={roadId === r.id} onPress={() => setRoad(r.id)} />)}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Weather" value={weather} onChangeText={setWeather} /></View>
            <View style={{ flex: 1 }}><Field label="Road conditions" value={cond} onChangeText={setCond} /></View>
          </View>
          <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Traffic, tyres, how it felt…" />
        </Panel>

        <Panel style={{ gap: 10 }}>
          <PhotoField label="Photos" multiple value={photos} onChange={setPhotos} onError={setErr} />
        </Panel>

        <Panel style={{ gap: 10 }}>
          <Caps style={{ color: C.foreground, fontSize: 12 }}>Who can see this ride</Caps>
          <VisibilityPicker value={visibility} onChange={setVisibility} disabled={saving} />
          <Text style={s.hint}>You can change this later from the ride page.</Text>
        </Panel>

        <Message text={err} />
        {limitHit ? <Button label="See ride options" icon="zap" variant="outline" onPress={() => router.push('/upgrade')} testID="save-upgrade" /> : null}
        <Button label={saving ? 'Saving…' : err ? 'Retry save' : 'Save ride'} icon="save" size="lg" disabled={!finished || saving} loading={saving} onPress={save} testID="save-ride" />
        {started && !finished ? <View style={[s.row, { justifyContent: 'center', gap: 6 }]}><Feather name="info" size={13} color={C.mutedForeground} /><Text style={s.hint}>Finish the ride to save it.</Text></View> : null}
        {!started ? <View style={[s.row, { justifyContent: 'center', gap: 6 }]}><Feather name="info" size={13} color={C.mutedForeground} /><Text style={s.hint}>Start a ride to log your stats.</Text></View> : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
