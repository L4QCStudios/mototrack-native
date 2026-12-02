import { Feather } from '@expo/vector-icons';
import { getGetRideEncountersQueryKey, useGetRideEncounters } from '@workspace/api-client-react';
import { router } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { CommunityScreeningNotice } from '@/components/community';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { RideCardFrame, RideRoute, RideStats, RideTitle } from '@workspace/mototrack-ui/components/native/ride-card';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { C, M, T, radii, s, space, useFocusRing } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono } from '@workspace/mototrack-ui/components/native/typography';
import { Avatar } from '@/components/ui';
import { RideMap } from '@/components/ride-map';
import { EncounterCard, EventChip, GroupChip, PublicSharingStatus, ridePoints, useFollowToggle } from '@/components/social';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { fmtNum, isDemo, shortDate } from '@/lib/geo';
import { formatRideTime, formatSpeed } from '@/lib/ride-metrics';
import { VISIBILITY, type Ride, type Visibility } from '@/lib/types';


export function useCheer() {
  const st = useRedline();
  const { create, remove } = useWrite();
  const [busy, setBusy] = useState<string | null>(null);
  const toggle = async (ride: Ride) => {
    if (!st.uid) { router.push('/login'); return; }
    if (busy) return;
    const mine = (st.kudosByRide.get(ride.id) ?? []).find((k) => k.created_by_id === st.uid);
    setBusy(ride.id);
    try {
      if (mine) { tap(); await remove('RideKudos', mine.id); }
      else { success(); await create('RideKudos', { ride_id: ride.id, giver_name: st.me?.display_name ?? 'Rider' }); }
    } catch { warn(); } finally { setBusy(null); }
  };
  return { toggle, busy };
}

export function RideCard({ ride }: { ride: Ride }) {
  const st = useRedline();
  const { toggle } = useCheer();
  const kudos = st.kudosByRide.get(ride.id) ?? [];
  const liked = !!st.uid && kudos.some((k) => k.created_by_id === st.uid);
  const comments = st.commentsByRide.get(ride.id)?.length ?? 0;
  const rider = st.riderByUser.get(ride.created_by_id);
  const photo = ride.photos?.[0];
  const { focusProps, ring } = useFocusRing();
  const own = st.uid === ride.created_by_id;
  const open = () => router.push({ pathname: '/rides/[rideId]', params: { rideId: ride.id } });
  return (
    <RideCardFrame testID={'ride-' + ride.id}>
      <Pressable accessibilityRole="link" accessibilityLabel={'Open ride ' + ride.title} {...focusProps}
        onPress={() => { tap(); open(); }} style={[{ gap: space['4'] }, ring]} testID={'open-ride-' + ride.id}>
      <View style={s.row}>
        <Avatar name={ride.rider_name ?? rider?.display_name} url={ride.rider_avatar || rider?.avatar_url} />
        <View style={{ flex: 1 }}>
          <Text style={s.label} numberOfLines={1}>{ride.rider_name ?? rider?.display_name ?? 'Rider'}</Text>
        </View>
        {isDemo(ride) ? <Chip small label="Demo" /> : null}
        {(ride.distance_mi ?? 0) < 0.5 ? <Chip small variant="warning" label="Didn't count: under 0.5 mi" testID={'nocount-' + ride.id} /> : null}
        {ride.event_id ? <EventChip /> : ride.group_id ? <GroupChip /> : null}
        {ride.ride_type ? <Chip small label={ride.ride_type} /> : null}
      </View>
      <RideTitle title={ride.title} date={shortDate(ride.ride_date)} />
      {photo ? <MediaImage uri={photo} style={{ height: M.mapHeight * 0.7, borderRadius: radii.control, backgroundColor: C.border }} contentFit="cover" transition={200} /> : null}
      {ridePoints(ride).length > 1 ? <RideMap points={ridePoints(ride)} lite height={M.rideRoute} /> : <RideRoute points={ride.trace} />}
      <View style={[s.row, { gap: space['2'] }]}>
        <Feather name="map-pin" size={M.icon} color={C.muted} />
        <Text style={s.hint} numberOfLines={1}>{ride.road_name || ride.ride_type || 'Ride'}</Text>
      </View>
      <RideStats stats={[
        { label: 'Distance', value: fmtNum(ride.distance_mi ?? 0, 1), unit: 'mi' },
        { label: own ? 'Time' : 'Time (approx.)', value: formatRideTime(ride.duration_min, !own) },
        { label: 'Top speed', value: formatSpeed(ride.max_speed_mph), unit: 'mph' },
      ]} />
      </Pressable>
      <View style={{ flexDirection: 'row', gap: space['3'], borderTopWidth: M.border, borderTopColor: C.border, paddingTop: space['3'] }}>
        <Pressable testID={'cheer-' + ride.id} accessibilityRole="button" accessibilityState={{ selected: liked }} accessibilityLabel={kudos.length + ' cheers'} onPress={() => toggle(ride)}
          style={[s.row, { gap: space['2'], minHeight: M.touch, paddingHorizontal: space['4'], borderRadius: radii.pill, borderWidth: M.border, borderColor: liked ? C.orange : C.border }]}>
          <Feather name="zap" size={M.icon} color={liked ? C.orange : C.muted} />
          <Text style={[s.label, { color: liked ? C.orange : C.chalk }]}><Text style={s.mono}>{kudos.length}</Text> cheers</Text>
        </Pressable>
        <View style={[s.row, { gap: space['2'], minHeight: M.touch }]} accessibilityLabel={comments + ' comments'}>
          <Feather name="message-square" size={M.icon} color={C.muted} />
          <Text style={[s.label, s.mono]}>{comments}</Text>
        </View>
      </View>
    </RideCardFrame>
  );
}

export function RideComments({ rideId }: { rideId: string }) {
  const st = useRedline();
  const { create } = useWrite();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = st.commentsByRide.get(rideId) ?? [];
  const post = async () => {
    if (!body.trim()) return;
    setBusy(true); setErr(null);
    try {
      await create('RideComment', { ride_id: rideId, body: body.trim(), author_name: st.me?.display_name ?? 'Rider' });
      setBody(''); success();
    } catch (e) { setErr(errMsg(e, 'Could not post that comment.')); warn(); } finally { setBusy(false); }
  };
  return (
    <Panel style={{ gap: space['3'] }}>
      <Caps style={{ color: C.chalk }}>Words of support ({list.length})</Caps>
      {list.length === 0 ? <Body muted>No comments yet — be the first to cheer them on.</Body> : list.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', gap: space['3'] }}>
          <Avatar name={c.author_name} url={c.author_avatar} size={M.avatarSmall} />
          <View style={{ flex: 1 }}>
            <Text style={s.caps}>{c.author_name ?? 'Rider'} · {shortDate(c.created_date)}</Text>
            <Body>{c.body}</Body>
          </View>
        </View>
      ))}
      {st.uid ? (
        <>
          <CommunityScreeningNotice privateOption={false} testID="comment-screening-notice" />
          <Field testID="comment-input" multiline value={body} onChangeText={setBody} placeholder="Nice line through that canyon — keep it up!" error={err} />
          <Button label="Post comment" icon="send" onPress={post} loading={busy} disabled={!body.trim()} testID="post-comment" />
        </>
      ) : <Button label="Sign in to comment" variant="outline" icon="log-in" onPress={() => router.push('/login')} />}
    </Panel>
  );
}

/** Owner-only "Riders you passed" history from generated encounters. No coordinates or pins. */
export function PassedRiders({ ride }: { ride: Ride }) {
  const st = useRedline();
  const enabled = !!st.uid && ride.created_by_id === st.uid;
  const q = useGetRideEncounters(ride.id, { query: { enabled, queryKey: [...getGetRideEncountersQueryKey(ride.id), st.uid ?? ''] } });
  const follow = useFollowToggle();
  if (!enabled) return null;
  const list = [...(q.data ?? [])].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  return (
    <View style={{ gap: space['3'] }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.chalk }}>Riders you passed</Caps>
        <View style={[s.row, { gap: space['1'] }]}><Feather name="eye-off" size={M.icon} color={C.muted} /><Caps>Only you</Caps></View>
      </View>
      <Message text={follow.err} />
      {q.isLoading ? <><Skeleton h={120} /><Skeleton h={120} /></> : q.isError ? (
        <Panel style={{ gap: space['3'] }}><Body muted>Could not load riders you passed.</Body><Button label="Try again" icon="refresh-cw" variant="outline" onPress={() => { void q.refetch(); }} /></Panel>
      ) : list.length === 0 ? (
        <Panel><Body muted>Nobody who shares their profile passed you on this ride. Only riders who opted in, are 18 or over, and are not blocked show up here.</Body></Panel>
      ) : list.map((e) => <EncounterCard key={e.id} e={e} busy={follow.busy(e.rider.user_id)} onFollow={() => follow.toggle(e.rider.user_id, e.following)} />)}
    </View>
  );
}

export function VisibilityPicker({ value, onChange, disabled }: { value: Visibility; onChange: (v: Visibility) => void; disabled?: boolean }) {
  return (
    <View style={{ gap: space['2'] }}>
      {VISIBILITY.map((o) => {
        const on = value === o.key;
        return (
          <Pressable key={o.key} testID={'vis-' + o.key} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected: on, disabled }}
            onPress={() => { tap(); onChange(o.key); }}
            style={({ pressed }) => [{ flexDirection: 'row', gap: space['3'], alignItems: 'flex-start', padding: space['3'], borderWidth: M.border, borderColor: on ? C.orange : C.border, backgroundColor: C.garage, borderRadius: radii.control, minHeight: M.touch, opacity: disabled ? 0.6 : 1 }, pressed && { transform: [{ scale: 0.99 }] }]}>
            <Feather name={o.icon} size={M.icon} color={on ? C.orange : C.muted} style={{ marginTop: space['1'] }} />
            <View style={{ flex: 1, gap: space['1'] }}>
              <Caps color={on ? C.orange : C.chalk}>{o.label}</Caps>
              <Text style={s.hint}>{o.desc}</Text>
            </View>
          </Pressable>
        );
      })}
      {value === 'public' ? <PublicSharingStatus /> : null}
    </View>
  );
}

export function RideVisibilityEditor({ ride, onRefresh }: { ride: Ride; onRefresh: () => Promise<unknown> }) {
  const { update } = useWrite();
  const current: Visibility = ride.visibility ?? 'public';
  const revision = ride.visibility_revision;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef(false);
  const set = async (v: Visibility) => {
    if (pending.current || uncertain || !revision || v === current) return;
    pending.current = true;
    setBusy(true); setErr(null);
    // Use the revision this screen rendered, never a newer background cache value.
    try { await update('Ride', ride.id, { visibility: v, expected_visibility_revision: revision }); success(); }
    catch (e) { setUncertain(true); setErr(errMsg(e, 'Could not confirm who can see this ride.')); warn(); }
    finally { pending.current = false; setBusy(false); }
  };
  const refresh = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await onRefresh();
      setUncertain(false); setErr(null);
    } catch (e) { setErr(errMsg(e, 'Could not confirm privacy. Reconnect and refresh before changing it again.')); }
    finally { pending.current = false; setBusy(false); }
  };
  return (
    <Panel style={{ gap: space['3'] }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.chalk }}>Who can see this ride</Caps>
        {busy ? <Caps>Updating</Caps> : null}
      </View>
      {uncertain || !revision ? <>
        <Body muted>Privacy is unconfirmed. Refresh to check the saved audience before changing it again.</Body>
        <Button label="Refresh privacy" icon="refresh-cw" variant="outline" loading={busy} disabled={busy} onPress={refresh} testID="refresh-ride-privacy" />
      </> : <VisibilityPicker value={current} onChange={set} disabled={busy} />}
      <CommunityScreeningNotice testID="ride-edit-screening-notice" />
      {err ? <Body muted>{err}</Body> : null}
    </Panel>
  );
}
