import { useAuth } from '@clerk/expo';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Alert, Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono } from '@workspace/mototrack-ui/components/native/typography';
import { RiderRow, useSocial, useSocialAct } from '@/components/social';
import { ErrorState, ScreenTop, SignInCTA, content } from '@/components/ui';
import { errMsg } from '@/lib/data';
import { stopRecordingForSignOut } from '@/lib/recording/runtime';
import type { SocialCommand, SocialZone } from '@workspace/api-client-react';
import { RideMap } from '@/components/ride-map';
import { purgeLocalRideData } from '@/lib/ride-data';

const RADII = [200, 300, 400, 500] as const;

function Toggle({ title, desc, on, onChange, busy, testID }: { title: string; desc: string; on: boolean; onChange: (v: boolean) => void; busy?: boolean; testID: string }) {
  return (
    <View style={{ gap: space['2'] }}>
      <Text style={s.label}>{title}</Text>
      <Body muted>{desc}</Body>
      <View style={{ flexDirection: 'row', gap: space['2'] }}>
        <Chip label="On" active={on} disabled={busy} onPress={() => !on && onChange(true)} testID={testID + '-on'} />
        <Chip label="Off" active={!on} disabled={busy} onPress={() => on && onChange(false)} testID={testID + '-off'} />
      </View>
    </View>
  );
}

export default function Privacy() {
  const social = useSocial();
  const { act, busy } = useSocialAct();
  const { signOut } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const [birth, setBirth] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; label: string; radius: number; lat: string; lng: string } | null>(null);
  const [zoneErr, setZoneErr] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [delOpen, setDelOpen] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [serverDeleted, setServerDeleted] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const d = social.data;
  const center = (() => {
    if (!editing) return null;
    const lat = Number(editing.lat), lng = Number(editing.lng);
    return editing.lat.trim() && editing.lng.trim() && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  })();

  const run = async (cmd: SocialCommand, key?: string, fail = 'Could not save that change.') => {
    setErr(null);
    try { await act(cmd, key); success(); return true; } catch (e) { warn(); setErr(errMsg(e, fail)); return false; }
  };
  const edit = (z: SocialZone | null) => {
    setZoneErr(null);
    setEditing(z ? { id: z.id, label: z.label, radius: z.radius_m, lat: String(z.lat), lng: String(z.lng) } : { id: null, label: '', radius: 300, lat: '', lng: '' });
  };
  const locate = async () => {
    setZoneErr(null); setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { setZoneErr('Location is off. Tap the map or type the coordinates instead.'); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setEditing((p) => p && { ...p, lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) });
    } catch { setZoneErr('Could not get your position. Tap the map or type the coordinates instead.'); } finally { setLocating(false); }
  };
  const saveZone = async () => {
    if (!editing) return;
    if (!editing.label.trim()) { setZoneErr('Name the zone, like Home or Work.'); return; }
    if (!center) { setZoneErr('Place the centre on the map or enter a valid latitude (-90 to 90) and longitude (-180 to 180).'); return; }
    setZoneErr(null);
    const cmd: SocialCommand = { kind: 'zone.save', label: editing.label.trim(), lat: center.lat, lng: center.lng, radius_m: editing.radius, ...(editing.id ? { target_id: editing.id } : {}) };
    if (await run(cmd, 'zone', 'Could not save the zone.')) setEditing(null);
  };
  const cleanupDevice = async (uid: string) => {
    setDelErr(null);
    try {
      await purgeLocalRideData(uid);
    } catch {
      warn(); setDelErr('Server data was deleted, but this device could not erase its local rides. Retry device cleanup before signing out.');
      return;
    }
    await signOut(); router.replace('/');
  };
  const deleteAll = async () => {
    const uid = social.uid;
    if (!uid) { setDelErr('Sign in again to delete your data.'); return; }
    if (confirm !== 'DELETE MY DATA') { setDelErr('Type DELETE MY DATA exactly to confirm.'); return; }
    setDelErr(null);
    try {
      await act({ kind: 'account.delete', confirmation: 'DELETE MY DATA' }, 'delete');
    } catch (e) { warn(); setDelErr(errMsg(e, 'Could not delete your data. Nothing was removed; try again.')); return; }
    setServerDeleted(uid);
    try { await stopRecordingForSignOut(); } catch { /* recording stop is best-effort; purge below removes drafts */ }
    setCleaning(true);
    try { await cleanupDevice(uid); } finally { setCleaning(false); }
  };
  const retryCleanup = async () => {
    if (!serverDeleted) return;
    setCleaning(true);
    try { await cleanupDevice(serverDeleted); } finally { setCleaning(false); }
  };


  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Profile" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <PageHeader eyebrow="Settings" title="Privacy" description="You decide who sees your rides and who can find you. Nobody ever sees your live location." />
        {!social.uid ? <SignInCTA text="Sign in to manage privacy" /> : social.isError ? <ErrorState onRetry={social.refetch} error={social.error} /> : !d ? (
          <View style={{ gap: space['3'] }}><Skeleton h={140} /><Skeleton h={140} /><Skeleton h={180} /></View>
        ) : (
          <>
            <Message text={err} />
            <Panel style={{ gap: space['4'] }}>
              <Caps style={{ color: C.chalk }}>Sharing</Caps>
              <Toggle testID="priv-tagging" title="Let riders I ride with tag me in group rides" on={d.settings.group_tagging} busy={busy === 'tag'}
                desc="When a ride looks like a group ride, we ask you first. You are only added after you confirm." onChange={(v) => run({ kind: 'privacy.update', group_tagging: v }, 'tag')} />
              <Toggle testID="priv-discovery" title="Let riders I pass see my profile after their ride" on={d.settings.passed_discovery} busy={busy === 'disc'}
                desc="They see your name, handle, avatar, bike, and a rough place and time. Never your route or exact location. Off by default."
                onChange={(v) => {
                  if (v && !d.settings.is_adult && !/^\d{4}-\d{2}-\d{2}$/.test(birth.trim())) { setErr('Add your birth date below first. Riders under 18 cannot be discovered.'); warn(); return; }
                  void run({ kind: 'privacy.update', passed_discovery: v, onboarding_done: true, ...(v && birth.trim() ? { birth_date: birth.trim() } : {}) }, 'disc');
                }} />
              {d.settings.passed_discovery && !d.settings.is_adult ? <Alert variant="warning" title="Not discoverable yet">We could not confirm you are 18 or over, so other riders will not see you.</Alert> : null}
            </Panel>

            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>Age check</Caps>
              <Body muted>{d.settings.is_adult ? 'Confirmed 18 or over. Your birth date stays private.' : 'Unknown or under 18: public rides and your profile are hidden from riders outside your crew. Passed-rider discovery also requires age 18 or over.'}</Body>
              <Field label="Birth date (private)" value={birth} onChangeText={setBirth} placeholder={d.settings.birth_date ?? 'YYYY-MM-DD'} keyboardType="numbers-and-punctuation" testID="priv-birth" />
              <Button label="Save birth date" variant="outline" icon="check" loading={busy === 'birth'} disabled={!/^\d{4}-\d{2}-\d{2}$/.test(birth.trim())}
                onPress={async () => { if (await run({ kind: 'privacy.update', birth_date: birth.trim() }, 'birth')) setBirth(''); }} />
            </Panel>

            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>Privacy zones</Caps>
              <Body muted>The start and end of any ride inside a zone are cut from what others see, never drawn on shared maps and never used for matching. Only you see these.</Body>
              {d.zones.length === 0 && !editing ? <Text style={s.hint}>No zones yet. Add one where your rides usually begin, like home or work.</Text> : null}
              {d.zones.map((z) => (
                <View key={z.id} style={s.row}>
                  <View style={{ flex: 1 }}><Text style={s.label}>{z.label}</Text><Text style={s.hint}><Mono size={T.caption.size}>{z.radius_m}</Mono> m radius</Text></View>
                  <Button size="sm" variant="outline" icon="edit-2" label="Edit" disabled={!!editing} onPress={() => edit(z)} testID={'zone-edit-' + z.id} />
                  <Button size="sm" variant="ghost" icon="trash-2" label="Remove" loading={busy === 'z' + z.id} onPress={() => run({ kind: 'zone.delete', target_id: z.id }, 'z' + z.id)} />
                </View>
              ))}
              {!editing ? <Button label="Add a zone" icon="plus" variant="outline" onPress={() => edit(null)} testID="zone-new" /> : (
                <View style={{ gap: space['3'] }}>
                  <Caps style={{ color: C.chalk }}>{editing.id ? 'Edit zone' : 'New zone'}</Caps>
                  <Field label="Zone name" value={editing.label} onChangeText={(v) => setEditing((p) => p && { ...p, label: v })} placeholder="Home" testID="zone-label" />
                  <Caps>Radius</Caps>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
                    {RADII.map((r) => <Chip key={r} label={r + ' m'} active={editing.radius === r} onPress={() => setEditing((p) => p && { ...p, radius: r })} />)}
                  </View>
                  <Caps>Centre</Caps>
                  <RideMap points={[]} zone={center ? { lat: center.lat, lng: center.lng, radius_m: editing.radius } : null}
                    onPick={(c) => setEditing((p) => p && { ...p, lat: c.lat.toFixed(6), lng: c.lng.toFixed(6) })} />
                  <Text style={s.hint}>Tap or long-press the map to place the centre. No need to be there.</Text>
                  <View style={{ flexDirection: 'row', gap: space['3'] }}>
                    <View style={{ flex: 1 }}><Field label="Latitude" value={editing.lat} onChangeText={(v) => setEditing((p) => p && { ...p, lat: v })} keyboardType="numbers-and-punctuation" placeholder="39.7392" testID="zone-lat" /></View>
                    <View style={{ flex: 1 }}><Field label="Longitude" value={editing.lng} onChangeText={(v) => setEditing((p) => p && { ...p, lng: v })} keyboardType="numbers-and-punctuation" placeholder="-104.9903" testID="zone-lng" /></View>
                  </View>
                  <Button label="Use my current location" icon="crosshair" variant="ghost" loading={locating} onPress={locate} />
                  <Message text={zoneErr} />
                  <Button label={editing.id ? 'Save zone' : 'Add zone'} icon="check" loading={busy === 'zone'} onPress={saveZone} testID="zone-save" />
                  <Button label="Cancel" variant="ghost" onPress={() => { setEditing(null); setZoneErr(null); }} />
                </View>
              )}
            </Panel>

            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>Blocked riders</Caps>
              {d.blocks.length === 0 ? <Body muted>You have not blocked anyone. Blocking hides you from each other everywhere.</Body> : d.blocks.map((b) => (
                <RiderRow key={b.user_id} rider={b} right={<Button size="sm" variant="outline" label="Unblock" loading={busy === 'u' + b.user_id} onPress={() => run({ kind: 'unblock', target_id: b.user_id }, 'u' + b.user_id)} />} />
              ))}
            </Panel>

            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.danger }}>Delete my data</Caps>
              <Body muted>Permanently deletes your account, rides, GPS points, group and match records. This cannot be undone.</Body>
              {!delOpen ? <Button label="Delete my data" variant="danger" icon="trash-2" onPress={() => setDelOpen(true)} testID="delete-open" /> : (
                <>
                  <Field label="Type DELETE MY DATA to confirm" value={confirm} onChangeText={setConfirm} autoCapitalize="characters" error={delErr} testID="delete-confirm" />
                  {serverDeleted ? (
                    <Button label="Retry device cleanup" variant="danger" icon="refresh-cw" loading={cleaning} disabled={cleaning} onPress={retryCleanup} testID="delete-retry-local" />
                  ) : (
                    <Button label="Permanently delete" variant="danger" icon="alert-triangle" loading={busy === 'delete' || cleaning} disabled={confirm !== 'DELETE MY DATA' || cleaning} onPress={deleteAll} testID="delete-run" />
                  )}
                  <Button label="Cancel" variant="ghost" onPress={() => { setDelOpen(false); setConfirm(''); setDelErr(null); }} />
                </>
              )}
            </Panel>
          </>
        )}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
