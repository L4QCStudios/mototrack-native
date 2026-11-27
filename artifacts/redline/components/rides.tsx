import { Feather } from '@expo/vector-icons';
import { getGetCrossedRidersQueryKey, useGetCrossedRiders } from '@workspace/api-client-react';
import { router } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Body, Button, Caps, Chip, Display, Field, Mono, Panel, StatBlock, s, success, tap, warn } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { duration, fmtNum, isDemo, shortDate } from '@/lib/geo';
import { VISIBILITY, type Ride, type Visibility } from '@/lib/types';

const C = colors.dark;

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
  const t = useColors();
  const { toggle } = useCheer();
  const kudos = st.kudosByRide.get(ride.id) ?? [];
  const liked = !!st.uid && kudos.some((k) => k.created_by_id === st.uid);
  const comments = st.commentsByRide.get(ride.id)?.length ?? 0;
  const rider = st.riderByUser.get(ride.created_by_id);
  const photo = ride.photos?.[0];
  return (
    <Panel testID={'ride-' + ride.id} onPress={() => router.push({ pathname: '/rides/[rideId]', params: { rideId: ride.id } })} style={{ gap: 12 }}>
      <View style={s.row}>
        <Avatar name={ride.rider_name ?? rider?.display_name} url={ride.rider_avatar || rider?.avatar_url} />
        <View style={{ flex: 1 }}>
          <Text style={[s.body, { fontFamily: 'Inter_600SemiBold' }]} numberOfLines={1}>{ride.rider_name ?? rider?.display_name ?? 'Rider'}</Text>
          <Text style={s.hint}>{shortDate(ride.ride_date)}</Text>
        </View>
        {isDemo(ride) ? <Chip small label="Demo" /> : null}
        {(ride.distance_mi ?? 0) < 0.5 ? <Chip small label="Didn't Count - Under 0.5 mi" testID={'nocount-' + ride.id} /> : null}
        {ride.ride_type ? <Chip small label={ride.ride_type} /> : null}
      </View>
      <Display size={22}>{ride.title}</Display>
      {photo ? <MediaImage uri={photo} style={{ height: 170, borderRadius: 2, backgroundColor: C.secondary }} contentFit="cover" transition={200} /> : null}
      <View style={[s.row, { gap: 6 }]}>
        <Feather name="map-pin" size={12} color={C.mutedForeground} />
        <Text style={s.hint} numberOfLines={1}>{ride.road_name || ride.ride_type || 'Ride'}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StatBlock label="Distance" value={fmtNum(ride.distance_mi ?? 0, 1)} unit="MI" accent size={20} />
        <StatBlock label="Time" value={duration(ride.duration_min)} size={20} />
        <StatBlock label="Top speed" value={Math.round(ride.max_speed_mph ?? 0)} unit="MPH" size={20} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}>
        <Pressable testID={'cheer-' + ride.id} hitSlop={6} onPress={() => toggle(ride)} style={[s.row, { gap: 6, paddingVertical: 4, paddingHorizontal: 8, borderWidth: 1, borderColor: liked ? t.primary : C.border, backgroundColor: liked ? t.primary + '1A' : 'transparent' }]}>
          <Feather name="zap" size={14} color={liked ? t.primary : C.mutedForeground} />
          <Text style={[s.caps, { color: liked ? t.primary : C.foreground }]}>{kudos.length} cheers</Text>
        </Pressable>
        <View style={[s.row, { gap: 6, paddingVertical: 4, paddingHorizontal: 8 }]}>
          <Feather name="message-square" size={14} color={C.mutedForeground} />
          <Text style={s.caps}>{comments}</Text>
        </View>
      </View>
    </Panel>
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
    <Panel style={{ gap: 12 }}>
      <Caps style={{ color: C.foreground }}>Words of support ({list.length})</Caps>
      {list.length === 0 ? <Body muted>No comments yet — be the first to cheer them on.</Body> : list.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', gap: 10 }}>
          <Avatar name={c.author_name} url={c.author_avatar} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={s.caps}>{c.author_name ?? 'Rider'} · {shortDate(c.created_date)}</Text>
            <Body>{c.body}</Body>
          </View>
        </View>
      ))}
      {st.uid ? (
        <>
          <Field testID="comment-input" multiline value={body} onChangeText={setBody} placeholder="Nice line through that canyon — keep it up!" error={err} />
          <Button label="Post comment" icon="send" onPress={post} loading={busy} disabled={!body.trim()} testID="post-comment" />
        </>
      ) : <Button label="Sign in to comment" variant="outline" icon="log-in" onPress={() => router.push('/login')} />}
    </Panel>
  );
}

export function PassedRiders({ ride }: { ride: Ride }) {
  const t = useColors();
  const enabled = !!ride.route_points && ride.route_points.length >= 2;
  const q = useGetCrossedRiders(ride.id, { query: { enabled, queryKey: getGetCrossedRidersQueryKey(ride.id) } });
  if (!enabled) return null;
  const rides = (q.data ?? []) as unknown as Ride[];
  return (
    <Panel style={{ gap: 10 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.foreground }}>Riders you crossed</Caps>
        <View style={[s.row, { gap: 4 }]}><Feather name="eye-off" size={12} color={t.primary} /><Caps color={t.primary} style={{ fontSize: 10 }}>Only you</Caps></View>
      </View>
      {q.isLoading ? <Body muted>Scanning the day…</Body> : q.isError ? <Body muted>Could not check crossings right now.</Body> : rides.length === 0 ? (
        <Body muted>No riders crossed your path on this one.</Body>
      ) : rides.map((r) => (
        <Pressable key={r.id} onPress={() => { tap(); router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } }); }} style={[s.row, { paddingVertical: 6 }]}>
          <Avatar name={r.rider_name} url={r.rider_avatar} size={32} />
          <View style={{ flex: 1 }}>
            <Text style={[s.body, { fontFamily: 'Inter_600SemiBold' }]}>{r.rider_name ?? 'Rider'}</Text>
            <Text style={s.hint} numberOfLines={1}>{r.title}</Text>
          </View>
          <Mono size={14} accent>{fmtNum(r.distance_mi ?? 0, 1)} MI</Mono>
        </Pressable>
      ))}
    </Panel>
  );
}

export function VisibilityPicker({ value, onChange, disabled }: { value: Visibility; onChange: (v: Visibility) => void; disabled?: boolean }) {
  const t = useColors();
  return (
    <View style={{ gap: 8 }}>
      {VISIBILITY.map((o) => {
        const on = value === o.key;
        return (
          <Pressable key={o.key} testID={'vis-' + o.key} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected: on, disabled }}
            onPress={() => { tap(); onChange(o.key); }}
            style={({ pressed }) => [{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 12, borderWidth: 1, borderColor: on ? t.primary : C.border, backgroundColor: on ? t.primary + '18' : C.card, opacity: disabled ? 0.6 : 1 }, pressed && { transform: [{ scale: 0.99 }] }]}>
            <Feather name={o.icon} size={16} color={on ? t.primary : C.mutedForeground} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Caps color={on ? t.primary : C.foreground}>{o.label}</Caps>
              <Text style={s.hint}>{o.desc}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function RideVisibilityEditor({ ride }: { ride: Ride }) {
  const { update } = useWrite();
  const current: Visibility = ride.visibility ?? 'public';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = async (v: Visibility) => {
    if (busy || v === current) return;
    setBusy(true); setErr(null);
    try { await update('Ride', ride.id, { visibility: v }); success(); }
    catch (e) { setErr(errMsg(e, 'Could not change who can see this ride.')); warn(); }
    finally { setBusy(false); }
  };
  return (
    <Panel style={{ gap: 10 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.foreground }}>Who can see this ride</Caps>
        {busy ? <Caps style={{ fontSize: 10 }}>Updating</Caps> : null}
      </View>
      <VisibilityPicker value={current} onChange={set} disabled={busy} />
      {err ? <Body muted>{err}</Body> : null}
    </Panel>
  );
}
