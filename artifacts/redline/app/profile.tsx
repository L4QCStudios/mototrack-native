import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { FriendQrCard } from '@/components/crew';
import { PhotoField } from '@/components/Sheet';
import { Avatar, BrandMark, Button, Caps, ChipSelect, Field, LoadingBlock, Message, PageHeader, Panel, ScreenTop, SignInCTA, StatBlock, s, success, tick, warn } from '@/components/ui';
import colors, { ACCENTS, type AccentKey } from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { fmtNum } from '@/lib/geo';
import { ICONS, useSettings } from '@/lib/theme';
import { EXPERIENCES, type Rider } from '@/lib/types';
import { stopRecordingForSignOut } from '@/lib/recording/runtime';
import { RideReminderSettings } from '@/components/RideReminderSettings';
import { useRideReminders } from '@/lib/reminders/provider';

const C = colors.dark;

function ProfileForm({ me }: { me: Rider }) {
  const { update } = useWrite();
  const [f, setF] = useState({ display_name: me.display_name ?? '', handle: me.handle ?? '', region: me.region ?? '', experience: me.experience ?? 'Everyday rider', bio: me.bio ?? '', avatar: me.avatar_url ? [me.avatar_url] : [] as string[] });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await update('Rider', me.id, { display_name: f.display_name.trim(), handle: f.handle.trim(), region: f.region.trim(), experience: f.experience, bio: f.bio.trim(), avatar_url: f.avatar[0] ?? '' });
      success(); setSaved(true); setTimeout(() => setSaved(false), 2500);
    } catch (e) { warn(); setErr(errMsg(e, 'Could not save your profile.')); } finally { setBusy(false); }
  };
  return (
    <Panel style={{ gap: 14 }}>
      <Caps style={{ color: C.foreground }}>Rider details</Caps>
      <View style={[s.row, { gap: 14 }]}>
        <Avatar name={f.display_name} url={f.avatar[0]} size={64} />
        <View style={{ flex: 1 }}><PhotoField label="Profile picture" value={f.avatar} onChange={(u) => setF((p) => ({ ...p, avatar: u }))} onError={setErr} /></View>
      </View>
      <Field label="Display name" value={f.display_name} onChangeText={set('display_name')} testID="profile-name" />
      <Field label="Handle" value={f.handle} onChangeText={set('handle')} placeholder="nightshift" autoCapitalize="none" />
      <Field label="Region" value={f.region} onChangeText={set('region')} placeholder="Front Range, CO" />
      <ChipSelect label="Experience" options={EXPERIENCES} value={f.experience as (typeof EXPERIENCES)[number]} onChange={set('experience')} />
      <Field label="Bio" value={f.bio} onChangeText={set('bio')} multiline placeholder="Weekend canyon chaser, coffee stop enthusiast." />
      <Message text={err} />
      {saved ? <Message tone="ok" text="Saved" /> : null}
      <Button label={busy ? 'Saving…' : 'Save profile'} icon="check" onPress={save} loading={busy} testID="save-profile" />
    </Panel>
  );
}

export default function Profile() {
  const t = useColors();
  const st = useRedline();
  const { signOut } = useAuth();
  const reminders = useRideReminders();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const settings = useSettings();
  const total = st.myRides.reduce((a, r) => a + (r.distance_mi ?? 0), 0);
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Home" right={st.uid ? <Button size="sm" variant="outline" icon="log-out" label="Sign out" disabled={signingOut} onPress={async () => {
        setSigningOut(true); setSignOutError(null);
        try { await stopRecordingForSignOut(); await reminders.detach(); await signOut(); router.replace('/'); }
        catch { setSignOutError('Could not safely finish signing out. Check your connection and location settings, then retry so this phone can be detached. Your draft is kept.'); }
        finally { setSigningOut(false); }
      }} testID="sign-out" /> : undefined} />
      <KeyboardAwareScrollViewCompat contentContainerStyle={s.content} bottomOffset={30}>
        <Message text={signOutError} />
        <PageHeader eyebrow="My profile" title={st.me?.display_name ?? 'Rider'} description="What other riders see when they look you up — your garage shows separately under My Garage." />
        {st.isLoading ? <LoadingBlock label="Loading profile…" /> : !st.uid ? <SignInCTA /> : (
          <>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Panel style={{ flex: 1 }}><StatBlock label="Rides logged" value={st.myRides.length} size={26} /></Panel>
              <Panel style={{ flex: 1 }}><StatBlock label="Total miles" value={fmtNum(total, 0)} accent size={26} /></Panel>
            </View>
            <Button label="Monthly stats" icon="bar-chart-2" variant="outline" onPress={() => router.push('/stats')} />
            <RideReminderSettings />
            {st.me ? <ProfileForm key={st.me.id} me={st.me} /> : <Panel><Caps>Your rider profile is still loading.</Caps></Panel>}
          </>
        )}
        <Panel style={{ gap: 14 }}>
          <Caps style={{ color: C.foreground }}>App settings</Caps>
          <Caps>Accent</Caps>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {(Object.keys(ACCENTS) as AccentKey[]).map((k) => (
              <Pressable key={k} accessibilityLabel={ACCENTS[k].label} onPress={() => { tick(); settings.setSettings({ accent: k }); }} testID={'accent-' + k}
                style={{ width: 40, height: 40, borderWidth: 2, borderColor: settings.accent === k ? C.foreground : 'transparent', padding: 3 }}>
                <View style={{ flex: 1, backgroundColor: ACCENTS[k].hex }} />
              </Pressable>
            ))}
          </View>
          <Caps>Icon</Caps>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {ICONS.map((i) => (
              <Pressable key={i.key} onPress={() => { tick(); settings.setSettings({ icon: i.key }); }} testID={'icon-' + i.key} style={{ alignItems: 'center', gap: 4, opacity: settings.icon === i.key ? 1 : 0.5 }}>
                <BrandMark icon={i.key} size={48} />
                <Caps style={{ fontSize: 10, color: settings.icon === i.key ? t.primary : C.mutedForeground }}>{i.label}</Caps>
              </Pressable>
            ))}
          </View>
          <Caps style={{ textTransform: 'none', letterSpacing: 0 }}>The icon brands the app header. Home-screen icons are fixed by the installed build.</Caps>
        </Panel>
        {st.uid ? <Button label="Security & two-step" icon="shield" variant="outline" onPress={() => router.push('/mfa')} /> : null}
        {st.me ? <FriendQrCard rider={st.me} /> : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
