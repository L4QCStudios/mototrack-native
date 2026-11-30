import { getGetSharedRideGroupQueryKey, useGetSharedRideGroup } from '@workspace/api-client-react';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading, Mono, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { RideMap } from '@/components/ride-map';
import { GroupChip, RiderRow, inviteLink, ridePoints, useSocial, useSocialAct, when } from '@/components/social';
import { ErrorState, ScreenTop, SignInCTA, content } from '@/components/ui';
import { errMsg } from '@/lib/data';
import { duration, fmtNum } from '@/lib/geo';
import { trCount } from '@/lib/localization/runtime';
import type { Ride } from '@/lib/types';

export default function GroupDetail() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const social = useSocial();
  const { act, busy } = useSocialAct();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const id = String(groupId ?? '');
  const q = useGetSharedRideGroup(id, { query: { enabled: !!id && !!social.uid, queryKey: [...getGetSharedRideGroupQueryKey(id), social.uid ?? ''] } });
  const g = q.data;
  const top = <ScreenTop back backLabel="Groups" />;
  if (!social.uid) return <View style={s.screen}>{top}<View style={content}><SignInCTA text="Sign in to see this group ride" /></View></View>;
  if (q.isLoading) return <View style={s.screen}>{top}<View style={content}><Skeleton h={M.mapHeight} /><Skeleton h={120} /></View></View>;
  if (q.isError || !g) return <View style={s.screen}>{top}<View style={content}><ErrorState onRetry={() => { void q.refetch(); }} error={q.error ?? undefined} /></View></View>;
  const rides = g.rides as unknown as Ride[];
  const isHost = g.host_id === social.uid;
  const link = g.code ? inviteLink('/group-join', g.code) : null;
  const respond = async (decision: 'confirmed' | 'declined') => {
    setErr(null);
    try { await act({ kind: 'group.respond', target_id: g.id, decision }, decision); success(); if (decision === 'declined') router.back(); }
    catch (e) { warn(); setErr(errMsg(e, 'Could not send your answer.')); }
  };
  const share = async () => {
    if (!link) return;
    tap();
    try { await Share.share({ title: 'Join my group ride', message: 'Join my MotoTrack group ride "' + g.name + '": ' + link, url: link }); }
    catch { await Clipboard.setStringAsync(link).catch(() => {}); setCopied(true); }
  };
  return (
    <View style={s.screen}>
      {top}
      <ScrollView contentContainerStyle={content}>
        <View style={[s.row, { justifyContent: 'space-between' }]}><Caps>{g.status === 'confirmed' ? 'Confirmed group ride' : 'Group ride · ' + g.status}</Caps><GroupChip /></View>
        <Heading level={1}>{g.name}</Heading>
        <Message text={err} />
        {g.my_status === 'suggested' ? (
          <Panel glow style={{ gap: space['3'] }}>
            <Heading level={3}>{g.prompt ?? 'Did you ride together? Confirm?'}</Heading>
            <View style={{ flexDirection: 'row', gap: space['3'] }}>
              <Button label="Confirm" icon="check" onPress={() => respond('confirmed')} loading={busy === 'confirmed'} style={{ flex: 1 }} />
              <Button label="Not me" variant="outline" onPress={() => respond('declined')} loading={busy === 'declined'} style={{ flex: 1 }} />
            </View>
          </Panel>
        ) : null}
        {g.source === 'invite' && g.my_status === 'confirmed' && g.status !== 'expired' ? (
          <Button label="Record with this group" icon="navigation" onPress={() => router.push({ pathname: '/record', params: { groupId: g.id } })} testID="group-record" />
        ) : null}
        <Panel style={{ gap: space['4'] }}>
          <RideMap points={[]} routes={rides.map((r) => ridePoints(r)).filter((p) => p.length > 1)} />
          <View style={{ flexDirection: 'row', gap: space['2'] }}>
            <StatBlock label="Combined" value={fmtNum(g.distance_mi, 1)} unit="mi" accent size={M.rideStat} />
            <StatBlock label="Time" value={duration(g.duration_min)} size={M.rideStat} />
            <StatBlock label="Riders" value={g.members.length} size={M.rideStat} />
          </View>
          <Text style={s.hint}>Routes and stats only include what each rider allows you to see.</Text>
        </Panel>
        {isHost && link && g.code ? (
          <Panel glow style={{ gap: space['3'], alignItems: 'center' }}>
            <Caps>Invite riders</Caps>
            <View style={{ padding: space['3'], backgroundColor: C.chalk }}><QRCode value={link} size={200} color={C.asphalt} backgroundColor={C.chalk} /></View>
            <Mono accent size={T['stat-medium']}>{g.code}</Mono>
            {g.expires_at ? <Text style={s.hint}>Code works until {when(g.expires_at)}</Text> : null}
            <View style={{ flexDirection: 'row', gap: space['3'], alignSelf: 'stretch' }}>
              <Button label={copied ? 'Copied' : 'Copy link'} icon={copied ? 'check' : 'copy'} variant="outline" style={{ flex: 1 }}
                onPress={async () => { await Clipboard.setStringAsync(link).catch(() => {}); success(); setCopied(true); }} />
              <Button label="Share" icon="share" variant="soft" style={{ flex: 1 }} onPress={share} testID="group-share" />
            </View>
          </Panel>
        ) : null}
        <Panel style={{ gap: space['2'] }}>
          <Caps style={{ color: C.chalk }}>{trCount('members', g.members.length)}</Caps>
          {g.members.map((m) => <RiderRow key={m.user_id} rider={m} onPress={() => router.push({ pathname: '/riders/[riderId]', params: { riderId: m.user_id } })} />)}
        </Panel>
        <Panel style={{ gap: space['2'] }}>
          <Caps style={{ color: C.chalk }}>Member rides</Caps>
          {rides.length === 0 ? <Body muted>No rides linked yet. Each rider's saved ride appears here.</Body> : rides.map((r) => (
            <Pressable key={r.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/rides/[rideId]', params: { rideId: r.id } })} style={[s.row, { minHeight: M.touch }]}>
              <View style={{ flex: 1 }}><Text style={s.label} numberOfLines={1}>{r.title}</Text><Text style={s.hint}>{r.rider_name ?? 'Rider'}</Text></View>
              <Text><Mono size={T.h3.size} accent>{fmtNum(r.distance_mi ?? 0, 1)}</Mono><Text style={s.unit}> mi</Text></Text>
            </Pressable>
          ))}
        </Panel>
      </ScrollView>
    </View>
  );
}
