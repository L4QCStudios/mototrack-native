import { useAuth } from '@clerk/expo';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetRedlineDataQueryKey, getGetRideSocialQueryKey, useActOnRideSocial, useGetRideSocial,
  type SocialCommand, type SocialEncounter, type SocialNotification, type SocialResult, type SocialRider,
} from '@workspace/api-client-react';
import * as Linking from 'expo-linking';
import { router, useIsFocused } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { C, M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { Sheet } from '@/components/Sheet';
import { Avatar } from '@/components/ui';
import { errMsg } from '@/lib/data';
import type { Ride, RoutePoint } from '@/lib/types';
import { useAppTour } from '@/lib/app-tour';

/** Social state keyed by the signed-in uid; data for any other owner is never surfaced. */
export function useSocial({ poll = false }: { poll?: boolean } = {}) {
  const { isLoaded, userId } = useAuth();
  const uid = userId ?? null;
  const q = useGetRideSocial({ query: { queryKey: [...getGetRideSocialQueryKey(), uid ?? 'guest'], enabled: isLoaded && !!uid, staleTime: 15000,
    refetchInterval: poll ? 20000 : false, refetchIntervalInBackground: false } });
  const data = q.data && uid && q.data.owner_id === uid ? q.data : undefined;
  return { data, uid, isLoading: !isLoaded || (!!uid && q.isLoading), isError: q.isError, error: q.error, refetch: () => { void q.refetch(); } };
}

/** Run a SocialCommand, then refresh social + bootstrap data. */
export function useSocialAct() {
  const qc = useQueryClient();
  const m = useActOnRideSocial();
  const mutate = useRef(m.mutateAsync);
  mutate.current = m.mutateAsync;
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (data: SocialCommand, key: string = data.kind): Promise<SocialResult> => {
    setBusy(key);
    try {
      const r = await mutate.current({ data });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetRideSocialQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() }),
        qc.invalidateQueries({ queryKey: ['regional-events'] }),
        qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith('/api/redline/social/') }),
      ]);
      return r;
    } finally { setBusy(null); }
  };
  return { act, busy };
}

/** Route geometry for display: owner sees full points, everyone else gets the trimmed simplified line. */
export function ridePoints(ride: Pick<Ride, 'simplified_route' | 'route_points'>, prefer: 'simplified' | 'full' = 'simplified'): RoutePoint[] {
  const simp = ride.simplified_route ?? [];
  const full = (ride.route_points ?? []) as RoutePoint[];
  return prefer === 'full' ? (full.length > 1 ? full : simp) : (simp.length > 1 ? simp : full);
}

export function inviteLink(path: string, code: string) {
  // Current app deep link (redline:// in builds, Expo Go/dev URL in preview, browser origin on web).
  return Linking.createURL(path, { queryParams: { code } });
}

export const when = (iso: string, locale = 'en-US') => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', calendar: 'gregory' });
};

/** Uppercase EVENT chip used on event compositions (chalk fill, asphalt text). */
export function EventChip() { return <Chip small variant="event" label="EVENT" />; }
export function GroupChip() { return <Chip small variant="live" label="Group ride" />; }

export function RiderRow({ rider, right, onPress }: { rider: SocialRider; right?: React.ReactNode; onPress?: () => void }) {
  return (
    <View style={[s.row, { minHeight: M.touch }]}>
      <Avatar name={rider.name} url={rider.avatar ?? undefined} size={M.avatarSmall} />
      <View style={{ flex: 1 }}>
        <Text style={s.label} numberOfLines={1} onPress={onPress}>{rider.name}</Text>
        <Text style={s.hint} numberOfLines={1}>@{rider.handle}{rider.bike ? ' · ' + rider.bike : ''}</Text>
      </View>
      {right}
    </View>
  );
}

/** One passed rider. Only rider, time, coarse place; never a coordinate or pin. */
export function EncounterCard({ e, onFollow, busy, disabled }: { e: SocialEncounter; onFollow?: () => void; busy?: boolean; disabled?: boolean }) {
  const open = () => router.push({ pathname: '/riders/[riderId]', params: { riderId: e.rider.user_id } });
  return (
    <Panel style={{ gap: space['3'] }} testID={'encounter-' + e.id}>
      <RiderRow rider={e.rider} onPress={open} />
      <View style={[s.row, { gap: space['2'] }]}>
        <Feather name="navigation" size={M.icon} color={C.muted} />
        <Text style={[s.hint, { flex: 1 }]} numberOfLines={2}>{e.coarse_place} · Around {when(e.at)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space['3'] }}>
        <Button size="sm" label={e.following ? 'Following' : 'Follow'} icon={e.following ? 'check' : 'user-plus'} variant={e.following ? 'soft' : 'primary'}
          onPress={onFollow} loading={busy} disabled={disabled || !onFollow} style={{ flex: 1 }} testID={'follow-' + e.id} />
        <Button size="sm" label="View profile" variant="outline" icon="user" onPress={open} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

/** Follow toggle wiring for encounter lists. Following never grants crew access. */
export function useFollowToggle() {
  const { act, busy } = useSocialAct();
  const [err, setErr] = useState<string | null>(null);
  const toggle = async (userId: string, following: boolean) => {
    setErr(null);
    try { await act({ kind: following ? 'unfollow' : 'follow', target_id: userId }, 'f' + userId); success(); }
    catch (e) { warn(); setErr(errMsg(e, 'Could not update follow.')); }
  };
  return { toggle, busy: (id: string) => busy === 'f' + id, err };
}

/**
 * One-time passed-discovery onboarding. Mount once (root or feed); shows only for signed-in riders
 * whose settings.onboarding_done is false, and closes for the session after any choice.
 */
export function DiscoveryConsent() {
  const tour = useAppTour();
  const social = useSocial();
  const { act, busy } = useSocialAct();
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const [birth, setBirth] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const st = social.data?.settings;
  const open = !!st && !st.onboarding_done && closedFor !== social.uid && !tour.blockConsent;
  const choose = async (on: boolean) => {
    if (on && !st?.is_adult && !/^\d{4}-\d{2}-\d{2}$/.test(birth.trim())) { setErr('Add your birth date (YYYY-MM-DD) so we can confirm you are 18 or over.'); warn(); return; }
    setErr(null);
    try {
      const cmd: SocialCommand = { kind: 'privacy.update', passed_discovery: on, onboarding_done: true };
      if (birth.trim()) cmd.birth_date = birth.trim();
      await act(cmd, on ? 'on' : 'off');
      success(); setClosedFor(social.uid);
    } catch (e) { warn(); setErr(errMsg(e, 'Could not save that choice. Try again.')); }
  };
  return (
    <Sheet open={open} onClose={() => setClosedFor(social.uid)} title="Riders you pass" eyebrow="Privacy">
      <Heading level={2}>Let riders you pass see your profile?</Heading>
      <Body muted>After a saved ride, MotoTrack can show riders who passed you on the road. If you turn this on, they see your name, handle, avatar, bike, and a rough place and time. Never your live location, exact route or GPS points.</Body>
      <Body muted>It stays off unless you choose it. Riders under 18 are never shown. You can change this anytime in Settings, Privacy.</Body>
      {!st?.is_adult ? <Field label="Birth date (kept private)" value={birth} onChangeText={setBirth} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" hint="Only used to confirm you are 18 or over." /> : null}
      <Message text={err} />
      <Button label="Let riders find me" icon="eye" onPress={() => choose(true)} loading={busy === 'on'} disabled={!!busy} testID="discovery-on" />
      <Button label="Keep me hidden" icon="eye-off" variant="outline" onPress={() => choose(false)} loading={busy === 'off'} disabled={!!busy} testID="discovery-off" />
    </Sheet>
  );
}

/** Visible Profile CTA for the same one-time choice (no auto-loop). */
export function DiscoveryCta() {
  const social = useSocial();
  const st = social.data?.settings;
  if (!st || st.onboarding_done) return null;
  return (
    <Panel glow style={{ gap: space['3'] }}>
      <Caps style={{ color: C.chalk }}>Finish privacy setup</Caps>
      <Body muted>Choose whether riders you pass can see your profile after their ride. Off until you decide.</Body>
      <Button label="Review privacy" icon="shield" variant="outline" onPress={() => router.push('/privacy')} testID="privacy-cta" />
    </Panel>
  );
}

/** Public sharing must not silently look successful while age eligibility hides it. */
export function PublicSharingStatus() {
  const social = useSocial();
  const { act, busy } = useSocialAct();
  const [birth, setBirth] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!social.uid || social.data?.settings.is_adult) return null;
  return (
    <Panel style={{ gap: space['3'] }} testID="public-sharing-status">
      <Caps>Public sharing eligibility</Caps>
      {social.isError ? <Body muted>Could not check public sharing. Retry before expecting your ride in All riders.</Body>
        : !social.data ? <Body muted>Checking whether your rides can appear in All riders…</Body> : (
          <>
            <Body muted>All riders only shows public rides from accounts confirmed as 18 or over. Until then, your ride stays saved but is hidden from riders outside your crew. Your birth date stays private. This does not turn on passed-rider discovery.</Body>
            <Field label="Birth date (private)" value={birth} onChangeText={setBirth} placeholder="YYYY-MM-DD"
              keyboardType="numbers-and-punctuation" testID="public-birth" />
            <Button label="Confirm age for public sharing" variant="outline" loading={busy === 'public-age'}
              disabled={!!busy || !/^\d{4}-\d{2}-\d{2}$/.test(birth.trim())} testID="public-age-save"
              onPress={async () => {
                setErr(null);
                try { await act({ kind: 'privacy.update', birth_date: birth.trim() }, 'public-age'); success(); setBirth(''); }
                catch (e) { warn(); setErr(errMsg(e, 'Could not confirm your age.')); }
              }} />
          </>
        )}
      {social.isError ? <Button label="Retry eligibility check" variant="outline" onPress={social.refetch} /> : null}
      <Message text={err} />
    </Panel>
  );
}

/** Where a notification leads. Group/event kinds open that page; follow/encounter kinds open the rider. */
function notifTarget(n: SocialNotification): (() => void) | null {
  const id = n.target_id;
  if (!id) return null;
  if (n.kind === 'ride_cheer' || n.kind === 'ride_comment') return () => router.push({ pathname: '/rides/[rideId]', params: { rideId: id } });
  if (n.kind.includes('group')) return () => router.push({ pathname: '/groups/[groupId]', params: { groupId: id } });
  if (n.kind.includes('event')) return () => router.push({ pathname: '/events/[eventId]', params: { eventId: id } });
  return () => router.push({ pathname: '/riders/[riderId]', params: { riderId: id } });
}

/** In-app activity list (follows, group prompts, events). Opening an item marks it read. */
export function ActivityPanel({ limit = 8 }: { limit?: number }) {
  const focused = useIsFocused();
  const social = useSocial({ poll: focused });
  const { act } = useSocialAct();
  const [err, setErr] = useState<string | null>(null);
  if (!social.uid) return null;
  if (social.isError) return (
    <Panel style={{ gap: space['3'] }}><Caps style={{ color: C.chalk }}>Activity</Caps><Message text="Could not load activity." /><Button size="sm" variant="outline" icon="refresh-cw" label="Retry" onPress={social.refetch} /></Panel>
  );
  const list = (social.data?.notifications ?? []).slice(0, limit);
  const unread = list.filter((n) => !n.read).length;
  const open = async (n: SocialNotification) => {
    setErr(null);
    const go = notifTarget(n);
    if (!n.read) { try { await act({ kind: 'notification.read', target_id: n.id }, 'n' + n.id); } catch (e) { setErr(errMsg(e, 'Could not mark as read.')); } }
    go?.();
  };
  return (
    <Panel style={{ gap: space['3'] }} testID="activity">
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.chalk }}>Activity</Caps>
        {unread ? <Chip small variant="live" label={unread + ' new'} /> : null}
      </View>
      <Message text={err} />
      {social.isLoading ? <Body muted>Loading activity…</Body> : list.length === 0 ? (
        <View style={[s.row, { gap: space['3'] }]}><Feather name="bell" size={M.icon} color={C.muted} /><Body muted>No activity yet. Follows, group ride prompts and event updates show up here.</Body></View>
      ) : list.map((n) => (
        <Button key={n.id} variant={n.read ? 'ghost' : 'soft'} icon={n.read ? 'bell' : 'bell'} label={n.message + ' · ' + when(n.created_at)}
          onPress={() => { void open(n); }} accessibilityLabel={(n.read ? '' : 'Unread. ') + n.message} testID={'notif-' + n.id} />
      ))}
    </Panel>
  );
}
