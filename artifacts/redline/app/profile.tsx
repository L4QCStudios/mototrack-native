import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { FriendQrCard } from '@/components/crew';
import { PhotoField } from '@/components/Sheet';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { ChipSelect } from '@workspace/mototrack-ui/components/native/chip';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { Avatar, ScreenTop, SignInCTA, content } from '@/components/ui';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { fmtNum } from '@/lib/geo';
import { EXPERIENCES, type Rider } from '@/lib/types';
import { stopRecordingForSignOut } from '@/lib/recording/runtime';
import { RideReminderSettings } from '@/components/RideReminderSettings';
import { EventReminderSettings } from '@/components/EventReminderSettings';
import { UsageLeaderboard } from '@/components/UsageLeaderboard';
import { ActivityPanel, DiscoveryCta } from '@/components/social';
import { useRideReminders } from '@/lib/reminders/provider';
import { useAppTour } from '@/lib/app-tour';
import { usePresentationBlocker } from '@/lib/presentation';
import { LanguageSettings } from '@/components/LanguageSettings';
import { CommunityScreeningNotice, useModerationAccess } from '@/components/community';
import { OwnContentReviewStatus } from '@/components/content-review';
import { LegalLinks } from '@/components/LegalLinks';


function ProfileForm({ me }: { me: Rider }) {
  const { update } = useWrite();
  const [f, setF] = useState({ display_name: me.display_name ?? '', handle: me.handle ?? '', region: me.region ?? '', experience: me.experience ?? 'Everyday rider', bio: me.bio ?? '', avatar: me.avatar_url ? [me.avatar_url] : [] as string[] });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  usePresentationBlocker(busy ||
    (['display_name', 'handle', 'region', 'bio'] as const).some(key => f[key].trim() !== (me[key] ?? '').trim()) ||
    f.experience !== (me.experience ?? 'Everyday rider') || (f.avatar[0] ?? '') !== (me.avatar_url ?? ''));
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await update('Rider', me.id, { display_name: f.display_name.trim(), handle: f.handle.trim(), region: f.region.trim(), experience: f.experience, bio: f.bio.trim(), avatar_url: f.avatar[0] ?? '' });
      success(); setSaved(true); setTimeout(() => setSaved(false), 2500);
    } catch (e) { warn(); setErr(errMsg(e, 'Could not save your profile.')); } finally { setBusy(false); }
  };
  return (
    <Panel style={{ gap: space['4'] }}>
      <Caps style={{ color: C.chalk }}>Rider details</Caps>
      <View style={[s.row, { gap: space['4'] }]}>
        <Avatar name={f.display_name} url={f.avatar[0]} size={M.avatarLarge} />
        <View style={{ flex: 1 }}><PhotoField label="Profile picture" value={f.avatar} onChange={(u) => setF((p) => ({ ...p, avatar: u }))} onError={setErr} /></View>
      </View>
      <Field label="Display name" value={f.display_name} onChangeText={set('display_name')} testID="profile-name" />
      <Field label="Handle" value={f.handle} onChangeText={set('handle')} placeholder="nightshift" autoCapitalize="none" />
      <Field label="Region" value={f.region} onChangeText={set('region')} placeholder="Front Range, CO" />
      <ChipSelect label="Experience" options={EXPERIENCES} value={f.experience as (typeof EXPERIENCES)[number]} onChange={set('experience')} />
      <Field label="Bio" value={f.bio} onChangeText={set('bio')} multiline placeholder="Weekend canyon chaser, coffee stop enthusiast." />
      <CommunityScreeningNotice privateOption={false} testID="profile-screening-notice" />
      <Message text={err} />
      {saved ? <Message tone="ok" text="Saved" /> : null}
      <Button label={busy ? 'Saving…' : 'Save profile'} icon="check" onPress={save} loading={busy} testID="save-profile" />
    </Panel>
  );
}

export default function Profile() {
  const st = useRedline();
  const { signOut } = useAuth();
  const reminders = useRideReminders();
  const tour = useAppTour();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const moderation = useModerationAccess();
  const total = st.myRides.reduce((a, r) => a + (r.distance_mi ?? 0), 0);
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Home" right={st.uid ? <Button size="sm" variant="outline" icon="log-out" label="Sign out" disabled={signingOut} onPress={async () => {
        setSigningOut(true); setSignOutError(null);
        try { await stopRecordingForSignOut(); await reminders.detach(); await signOut(); router.replace('/'); }
        catch { setSignOutError('Could not safely finish signing out. Check your connection and location settings, then retry so this phone can be detached. Your draft is kept.'); }
        finally { setSigningOut(false); }
      }} testID="sign-out" /> : undefined} />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <Message text={signOutError} />
        <PageHeader eyebrow="My profile" title={st.me?.display_name ?? 'Rider'} description="What other riders see when they look you up — your garage shows separately under My Garage." />
        {st.isLoading ? <LoadingBlock label="Loading profile…" /> : !st.uid ? <SignInCTA /> : (
          <>
            <View style={{ flexDirection: 'row', gap: space['3'] }}>
              <Panel style={{ flex: 1 }}><StatBlock label="Rides logged" value={st.myRides.length} size={M.rideStat} /></Panel>
              <Panel style={{ flex: 1 }}><StatBlock label="Total distance" value={fmtNum(total, 1)} unit="mi" accent size={M.rideStat} /></Panel>
            </View>
            <Button label="Monthly stats" icon="bar-chart-2" variant="outline" onPress={() => router.push('/stats')} />
            <DiscoveryCta />
            <ActivityPanel />
            <UsageLeaderboard key={st.uid} />
            <View style={{ flexDirection: 'row', gap: space['3'] }}>
              <Button label="Privacy" icon="shield" variant="outline" onPress={() => router.push('/privacy')} style={{ flex: 1 }} testID="open-privacy" />
              <Button label="Group rides" icon="users" variant="outline" onPress={() => router.push('/groups')} style={{ flex: 1 }} testID="open-groups" />
            </View>
            {!moderation.authorized && !moderation.isLoading ? <OwnContentReviewStatus /> : null}
            {moderation.authorized ? <Button label="Review reports and held content" icon="flag" variant="outline" onPress={() => router.push('/moderation')} testID="open-moderation" /> : null}
            <RideReminderSettings />
            <EventReminderSettings />
            <Button label="Replay app tour" icon="compass" variant="outline" onPress={tour.replay} testID="replay-app-tour" />
            <Message tone="warn" text={tour.notice} />
            {st.me ? <ProfileForm key={st.me.id} me={st.me} /> : <Panel><Caps>Your rider profile is still loading.</Caps></Panel>}
          </>
        )}
        <LanguageSettings />
        <Panel style={{ gap: space['3'] }}>
          <Caps style={{ color: C.chalk }}>App settings</Caps>
          <Body muted>MotoTrack uses one fixed look so every screen reads the same on the road.</Body>
          <Button label="View design system" icon="layers" variant="neutral" onPress={() => router.push('/styleguide')} testID="open-styleguide" />
        </Panel>
        {st.uid ? <Button label="Security & two-step" icon="shield" variant="outline" onPress={() => router.push('/mfa')} /> : null}
        {st.me ? <FriendQrCard rider={st.me} /> : null}
        <LegalLinks />
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
