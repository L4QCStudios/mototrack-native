import { usableGarageBikes } from '@/lib/garage-access';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { VisibilityPicker } from '@/components/rides';
import { PhotoField } from '@/components/Sheet';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { success, tick, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PermissionPrimer, RideMap, RideSaveAssociations } from '@/components/recording-extras';
import { RideOutboxStatus } from '@/components/ride-outbox';
import { TelemetryDial } from '@workspace/mototrack-ui/components/native/telemetry-chart';
import { C, M, T, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop, SignInCTA, content } from '@/components/ui';
import { useRideRecorder } from '@/hooks/useRideRecorder';
import { errMsg, useRedline } from '@/lib/data';
import { rideLimitUsage, useUsage } from '@/lib/usage';
import { clock, fmtNum, normalizeTrace } from '@/lib/geo';
import { RIDE_TYPES, type Visibility } from '@/lib/types';
import { defaultDetails, elapsedSeconds, recordedPeakMph, type RideDetails } from '@/lib/recording/model';
import { averageMph, formatSpeed } from '@/lib/ride-metrics';
import { getRecordingSnapshot, locationPrimerRequired } from '@/lib/recording/runtime';
import { useRideOutbox } from '@/lib/recording/outbox-provider';
import { uploadStore } from '@/lib/recording/outbox-store';
import { usePresentationBlocker } from '@/lib/presentation';
import { CommunityScreeningNotice } from '@/components/community';

const SHORT_MSG = "Ride too short - not counted. Rides under 0.5 miles don't use a free ride.";

export default function Record() {
  const st = useRedline();
  const rec = useRideRecorder();
  const outbox = useRideOutbox();
  const params = useLocalSearchParams<{ groupId?: string; eventId?: string }>();
  const [idleDetails, setIdleDetails] = useState<RideDetails>(defaultDetails);
  usePresentationBlocker(!rec.draft && JSON.stringify(idleDetails) !== JSON.stringify(defaultDetails()));
  const { title, type, bikeSel, weather, cond, notes, photos, visibility, groupId, eventId } = { ...defaultDetails(), ...(rec.draft?.details ?? idleDetails) };
  useEffect(() => {
    if (!params.groupId && !params.eventId) return;
    const association = { ...(params.groupId ? { groupId: params.groupId } : {}), ...(params.eventId ? { eventId: params.eventId } : {}) };
    if (rec.draft) void rec.updateDetails(association).catch(() => {});
    else setIdleDetails(previous => ({ ...previous, ...association }));
    router.setParams({ groupId: undefined, eventId: undefined });
  }, [params.groupId, params.eventId]);
  const setDetail = <K extends keyof RideDetails>(key: K) => (value: RideDetails[K]) => {
    if (rec.draft) void rec.updateDetails({ [key]: value }).catch(() => {});
    else setIdleDetails(previous => ({ ...previous, [key]: value }));
  };
  const setTitle = setDetail('title'), setType = setDetail('type'), setBike = setDetail('bikeSel');
  const setWeather = setDetail('weather'), setCond = setDetail('cond'), setNotes = setDetail('notes');
  const setPhotos = setDetail('photos'), setVisibility = setDetail('visibility');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const savingRef = useRef(false);
  const usage = useUsage();
  const startLatch = useRef(false);
  const [startErr, setStartErr] = useState<string | null>(null);
  const [shortMsg, setShortMsg] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState(false);
  const [primer, setPrimer] = useState(false);

  const usableBikes = usableGarageBikes(st.myBikes, usage.isPro);
  const primary = usableBikes.find((b) => b.is_primary) ?? usableBikes[0];
  const bikeId = bikeSel ?? primary?.id ?? '';
  const label = rec.status === 'recording' ? 'Recording' : rec.status === 'paused' ? 'Paused' : rec.status === 'finished' ? 'Finished' : 'Standby';
  const started = rec.status !== 'idle' || rec.points.length > 0;
  const statusCol = rec.status === 'recording' ? C.danger : rec.status === 'paused' ? C.warning : C.orange;
  const detailsLocked = saving || !!rec.draft?.savePayload || !rec.ready || rec.busy;
  const peakSpeed = recordedPeakMph(rec.draft);

  if (!st.isLoading && !st.uid) {
    return (
      <View style={s.screen}>
        <ScreenTop brand />
        <View style={[content, { gap: space['4'] }]}>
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
      if (res === 'ok') await rec.start({ ...idleDetails, bikeSel: bikeId || null });
      else if (res === 'blocked') router.push('/upgrade');
      else { setStartErr("Couldn't confirm your ride allowance. Check your connection and retry."); warn(); }
    } finally { startLatch.current = false; }
  };
  const finish = async () => {
    if (!await rec.stop()) return;
    const draft = getRecordingSnapshot().draft;
    const tooShort = draft && draft.distance < 0.5 && elapsedSeconds(draft, Date.now()) < 60 && (draft.metricPointCount ?? draft.pointCount) < 10;
    if (tooShort && await rec.reset()) { setIdleDetails(defaultDetails()); setErr(null); setLimitHit(false); setShortMsg(SHORT_MSG); tick(); }
  };
  const explainOrStart = async () => {
    try { if (await locationPrimerRequired()) setPrimer(true); else await startRide(); }
    catch { setPrimer(true); }
  };
  const discard = async () => {
    if (savingRef.current) return;
    if (!confirmDiscard) { setConfirmDiscard(true); warn(); return; }
    if (await rec.reset()) { setConfirmDiscard(false); setIdleDetails(defaultDetails()); setErr(null); setLimitHit(false); }
  };
  const save = async () => {
    if (savingRef.current || !finished || !rec.ready || rec.busy) return;
    savingRef.current = true;
    setSaving(true); setErr(null); setLimitHit(false); setConfirmDiscard(false);
    const bike = usableBikes.find((b) => b.id === bikeId);
    if (bikeId && !bike && !rec.draft?.savePayload) {
      setErr('That motorcycle is locked or unavailable. Choose your available bike or No motorcycle before saving.');
      savingRef.current = false; setSaving(false); return;
    }
    const recordingOwner = st.uid;
    let r: { id?: string; discarded?: boolean; message?: string } | undefined;
    try {
      const payload = await rec.prepareSave({
        title: title.trim() || type + ' ride',
        rider_name: st.me?.display_name ?? 'Rider',
        rider_avatar: st.me?.avatar_url ?? '',
        ride_date: new Date(rec.draft!.startedAt).toISOString().slice(0, 10),
        ride_type: type,
        distance_mi: rec.distance,
        duration_min: rec.seconds / 60,
        avg_speed_mph: averageMph(rec.distance, rec.seconds) ?? undefined,
        max_speed_mph: peakSpeed ?? undefined,
        motorcycle_id: bike?.id ?? '',
        motorcycle_label: bike ? bike.nickname + ' · ' + bike.make + ' ' + bike.model : '',
        weather, road_conditions: cond, notes: notes.trim(), photos,
        visibility,
        group_id: groupId, event_id: eventId,
        trace: normalizeTrace(rec.points),
        route_points: rec.points,
      });
      const key = await outbox.enqueue(payload);
      // Only clear the active draft AFTER the durable local queue acknowledges it.
      if (getRecordingSnapshot().owner !== recordingOwner) return;
      if (!await rec.reset()) throw new Error('The ride is queued, but the original draft could not be cleared. Retry safely.');
      setIdleDetails(defaultDetails());
      await outbox.flush();
      const saved = recordingOwner ? await uploadStore.get(recordingOwner, key) : null;
      r = saved?.state === 'synced' ? { id: saved.remoteId ?? undefined, discarded: saved.discarded } : undefined;
    } catch (e) {
      const lim = rideLimitUsage(e);
      if (lim) { usage.setUsage(lim); setLimitHit(true); setErr(errMsg(e, 'You have reached this month\'s ride limit.') + ' Your GPS track and details are kept.'); }
      else setErr(errMsg(e, 'Could not save this ride.') + ' Your GPS track and details are kept, so you can retry.');
      warn(); savingRef.current = false; setSaving(false); return;
    }
    savingRef.current = false; setSaving(false);
    if (getRecordingSnapshot().owner !== recordingOwner) return;
    if (r?.discarded) { setShortMsg(r.message || SHORT_MSG); tick(); return; }
    success();
    if (r?.id) { router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } }); void usage.maybeInterstitial(); }
  };

  return (
    <View style={s.screen}>
      <ScreenTop brand right={<View style={[s.row, { gap: space['2'], borderWidth: M.border, borderColor: statusCol, paddingHorizontal: space['3'], paddingVertical: space['2'] }]}>
        <View style={{ width: space['2'], height: space['2'], borderRadius: radii.control, backgroundColor: statusCol }} />
        <Text style={[s.caps, { color: statusCol }]}>{label}</Text>
      </View>} />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        {rec.status === 'idle' || finished ? <RideOutboxStatus /> : null}
        {shortMsg ? <Message tone="warn" text={'Not saved. ' + shortMsg} /> : null}
        <Panel glow={rec.status === 'recording'} style={{ gap: space['4'] }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Caps color={statusCol}>{label}</Caps>
            <Mono size={M.rideStat}>{clock(rec.seconds)}</Mono>
          </View>
          <View style={{ alignItems: 'center' }}><TelemetryDial speed={rec.speed} live={rec.status === 'recording'} /></View>
          <RideMap points={rec.points} height={M.mapHeight} live={rec.status === 'recording'} />
          <Text style={s.hint}>{rec.points.length} GPS points</Text>
          <View style={{ flexDirection: 'row', gap: space['3'] }}>
            <StatBlock label="Distance" value={fmtNum(rec.distance, 2)} unit="mi" accent />
            <StatBlock label="Top" value={formatSpeed(peakSpeed)} unit="mph" />
            <StatBlock label="Points" value={rec.points.length} />
          </View>
          <Message text={rec.error} />
          <Message text={rec.draft?.interruption} />
          {rec.settingsAvailable ? <Button label="Open location settings" icon="settings" variant="outline" onPress={() => { void Linking.openSettings().catch(() => setErr('Could not open system Settings. Open your phone settings and allow location for MotoTrack.')); }} testID="rec-settings" /> : null}
          {rec.status === 'idle' && !primer && <Button label={!rec.ready ? 'Loading recording…' : usage.checking ? 'Checking rides…' : 'Start ride'} icon="play" size="lg" loading={usage.checking || rec.busy} disabled={saving || usage.checking || rec.busy || !rec.ready || !outbox.ready} onPress={explainOrStart} testID="rec-start" />}
          {primer && rec.status === 'idle' ? <PermissionPrimer onContinue={() => { setPrimer(false); void startRide(); }} onCancel={() => setPrimer(false)} /> : null}
          {rec.status === 'idle' && startErr ? <View style={{ gap: space['2'] }}><Message text={startErr} /><Button label="Retry" icon="refresh-cw" variant="outline" onPress={startRide} testID="rec-start-retry" /></View> : null}
          {rec.status === 'recording' && (
            <View style={{ flexDirection: 'row', gap: space['3'] }}>
              <Button label="Pause" icon="pause" variant="outline" size="lg" disabled={rec.busy} onPress={() => { tick(); void rec.pause(); }} style={{ flex: 1 }} testID="rec-pause" />
              <Button label="Finish" icon="flag" size="lg" disabled={rec.busy} onPress={finish} style={{ flex: 1 }} testID="rec-finish" />
            </View>
          )}
          {rec.status === 'paused' && (
            <View style={{ flexDirection: 'row', gap: space['3'] }}>
              <Button label="Resume" icon="play" variant="soft" size="lg" disabled={rec.busy} onPress={rec.resume} style={{ flex: 1 }} testID="rec-resume" />
              <Button label="Finish" icon="flag" size="lg" disabled={rec.busy} onPress={finish} style={{ flex: 1 }} testID="rec-finish-paused" />
            </View>
          )}
          {rec.status === 'finished' && (
            <View style={{ gap: space['2'] }}>
              <Button label={confirmDiscard ? 'Tap again to discard' : 'Discard and reset'} icon="trash-2" variant="danger" size="lg" disabled={saving || rec.busy} onPress={discard} testID="rec-reset" />
              {confirmDiscard ? <Button label="Keep this ride" variant="outline" onPress={() => setConfirmDiscard(false)} /> : null}
            </View>
          )}
          <Text style={s.hint} testID="rec-support">{rec.notice}</Text>
          {rec.draft ? <Text style={s.hint}>Your route and ride details are kept on this device until saved or discarded.</Text> : null}
        </Panel>

        {rec.draft?.savePayload ? <Message text="This save is preserved for safe retries. Retry the original save, then edit the ride from its page." /> : null}
        <View pointerEvents={detailsLocked ? 'none' : 'auto'} style={{ gap: space['4'] }}>
        <Panel style={{ gap: space['4'] }}>
          <Caps style={{ color: C.chalk }}>Ride details</Caps>
          <Field label="Title" value={title} editable={!detailsLocked} onChangeText={setTitle} placeholder="Sunday canyon cruise" testID="ride-title" />
          <View style={{ gap: space['2'] }}>
            <Caps>Ride type</Caps>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>{RIDE_TYPES.map((r) => <Chip key={r} testID={'ride-type-' + r} label={r} active={type === r} disabled={detailsLocked} onPress={() => setType(r)} />)}</View>
          </View>
          <View style={{ gap: space['2'] }}>
            <Caps>Motorcycle</Caps>
            {bikeId && !usableBikes.some(b => b.id === bikeId) ? <Body muted>Your selected motorcycle is locked or unavailable. Choose an available bike or save without a motorcycle.</Body> : null}
            {usableBikes.length === 0 ? (
              <View style={[s.row, { justifyContent: 'space-between' }]}><Body muted>No bikes in garage</Body><Button size="sm" variant="outline" label="Add bike" onPress={() => router.navigate('/garage')} /></View>
            ) : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>{usableBikes.map((b) => <Chip key={b.id} label={b.nickname} active={bikeId === b.id} disabled={detailsLocked} onPress={() => setBike(b.id)} />)}</View>}
            <Chip label="No motorcycle" active={!bikeId} disabled={detailsLocked} onPress={() => setBike('')} testID="ride-no-motorcycle" />
          </View>
          <View style={{ flexDirection: 'row', gap: space['3'] }}>
            <View style={{ flex: 1 }}><Field label="Weather" value={weather} editable={!detailsLocked} onChangeText={setWeather} /></View>
            <View style={{ flex: 1 }}><Field label="Road conditions" value={cond} editable={!detailsLocked} onChangeText={setCond} /></View>
          </View>
          <Field label="Notes" value={notes} editable={!detailsLocked} onChangeText={setNotes} multiline placeholder="Traffic, tyres, how it felt…" />
        </Panel>

        <Panel style={{ gap: space['3'] }}>
          <PhotoField label="Photos" multiple value={photos} onChange={setPhotos} onError={setErr} />
        </Panel>

        <Panel style={{ gap: space['3'] }}>
          <Caps style={{ color: C.chalk }}>Who can see this ride</Caps>
          <VisibilityPicker value={visibility as Visibility} onChange={setVisibility} disabled={detailsLocked} />
          <Text style={s.hint}>You can change this later from the ride page.</Text>
        </Panel>
        <RideSaveAssociations eventId={eventId} groupId={groupId} onEventChange={setDetail('eventId')} onGroupChange={setDetail('groupId')}
          startedAt={rec.draft?.startedAt ?? Date.now()} endedAt={rec.draft?.lastFixAt || Date.now()} disabled={detailsLocked} />
        </View>

        <CommunityScreeningNotice testID="ride-save-screening-notice" />
        <Message text={err} />
        {limitHit ? <Button label="See ride options" icon="zap" variant="outline" onPress={() => router.push('/upgrade')} testID="save-upgrade" /> : null}
        <Button label={saving ? 'Saving…' : err || rec.draft?.savePayload ? 'Retry save' : 'Save ride'} icon="save" size="lg" disabled={!finished || saving || rec.busy || !rec.ready} loading={saving} onPress={save} testID="save-ride" />
        {started && !finished ? <View style={[s.row, { justifyContent: 'center', gap: space['2'] }]}><Feather name="info" size={M.icon} color={C.muted} /><Text style={s.hint}>Finish the ride to save it.</Text></View> : null}
        {!started ? <View style={[s.row, { justifyContent: 'center', gap: space['2'] }]}><Feather name="info" size={M.icon} color={C.muted} /><Text style={s.hint}>Start a ride to log your stats.</Text></View> : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
