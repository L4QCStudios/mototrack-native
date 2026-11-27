import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { RideCard } from '@/components/rides';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { SectionTitle } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { Avatar, ErrorState, ScreenTop, content } from '@/components/ui';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Sheet } from '@/components/Sheet';
import { useSocial, useSocialAct } from '@/components/social';
import { sendCrewRequest } from '@/lib/crew';
import { getGetRedlineEntityQueryKey, useGetRedlineEntity } from '@workspace/api-client-react';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import type { Rider } from '@/lib/types';
import { isDemo } from '@/lib/geo';


export default function RiderProfile() {
  const { riderId } = useLocalSearchParams<{ riderId: string }>();
  const st = useRedline();
  const { create } = useWrite();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const social = useSocial();
  const { act, busy: sBusy } = useSocialAct();
  const [sheet, setSheet] = useState<'block' | 'report' | null>(null);
  const [reason, setReason] = useState('');
  const [sErr, setSErr] = useState<string | null>(null);
  // riderId may be a Rider.id or a user id (created_by_id)
  const local = st.riders.find((r) => r.id === riderId) ?? st.riderByUser.get(riderId) ?? null;
  // Fetch the individual Rider by row id (bootstrap is a bounded window). Keyed per viewer.
  const rowId = local?.id ?? riderId ?? '';
  const one = useGetRedlineEntity('Rider', rowId, { query: { enabled: !!rowId && !st.isLoading, retry: 1, queryKey: [...getGetRedlineEntityQueryKey('Rider', rowId), st.uid ?? 'guest'] } });
  const fetched = one.data as unknown as Rider | undefined;
  const rider = fetched && fetched.created_by_id ? fetched : local;
  if (st.isLoading || (!rider && one.isLoading)) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={content}><LoadingBlock label="Loading rider…" /></View></View>;
  if (!rider && one.isError && (one.error as { status?: number } | null)?.status !== 404) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={content}><ErrorState onRetry={() => { void one.refetch(); }} error={one.error} /></View></View>;
  if (!rider) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={content}><EmptyState icon="user-x" title="Rider not found" description="This profile isn't available." /></View></View>;
  const uid = rider.created_by_id;
  const isMe = uid === st.uid;
  const rel = st.relation(uid);
  const bikes = st.bikes.filter((b) => b.created_by_id === uid);
  const rides = st.rides.filter((r) => r.created_by_id === uid).slice(0, 6);
  const following = !!social.data?.following.includes(uid);
  const blocked = !!social.data?.blocks.some((b) => b.user_id === uid);
  const run = async (kind: 'follow' | 'unfollow' | 'block' | 'unblock' | 'report', okText: string) => {
    setSErr(null);
    try {
      await act({ kind, target_id: uid, ...(kind === 'report' ? { reason: reason.trim() } : {}) }, kind);
      success(); setMsg({ text: okText, ok: true }); setSheet(null); setReason('');
    } catch (e) { warn(); setSErr(errMsg(e, 'Could not complete that. Try again.')); }
  };
  const add = async () => {
    setBusy(true);
    try {
      const r = await sendCrewRequest(st, create, rider);
      if (r.ok) { success(); setMsg({ text: "Request sent — they'll see it in their crew page.", ok: true }); } else { warn(); setMsg({ text: r.message, ok: false }); }
    } catch (e) { warn(); setMsg({ text: errMsg(e, 'Could not send that request.'), ok: false }); } finally { setBusy(false); }
  };
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Crew" />
      <ScrollView contentContainerStyle={content}>
        <Panel glow style={{ gap: space['3'] }}>
          <View style={[s.row, { gap: space['4'] }]}>
            <Avatar name={rider.display_name} url={rider.avatar_url} size={M.avatarLarge} />
            <View style={{ flex: 1, gap: space['1'] }}>
              <Heading level={1}>{rider.display_name}</Heading>
              {rider.handle ? <Mono size={T.h3.size} accent>@{rider.handle}</Mono> : null}
              {rider.region ? <Text style={s.hint}>{rider.region}</Text> : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
            {rider.experience ? <Chip small label={rider.experience} /> : null}
            {isDemo(rider) ? <Chip small label="Demo rider" /> : null}
          </View>
          {rider.bio ? <Body muted>{rider.bio}</Body> : null}
          {!isMe && st.uid ? (
            rel === 'accepted' ? <Button label="In your crew" icon="check" variant="soft" disabled /> :
            rel === 'pending' || msg?.ok ? <Button label="Request sent" icon="check" variant="outline" disabled /> :
            <Button label="Add to crew" icon="user-plus" onPress={add} loading={busy} testID="add-to-crew" />
          ) : null}
          {!isMe && st.uid && !blocked ? (
            <Button label={following ? 'Following' : 'Follow'} icon={following ? 'check' : 'user-plus'} variant={following ? 'soft' : 'outline'} loading={sBusy === 'follow' || sBusy === 'unfollow'}
              onPress={() => run(following ? 'unfollow' : 'follow', following ? 'Unfollowed.' : 'Following. This does not add them to your crew.')} testID="follow-rider" />
          ) : null}
          {!isMe && st.uid ? (
            <View style={{ flexDirection: 'row', gap: space['3'] }}>
              {blocked ? <Button label="Unblock" variant="outline" icon="unlock" loading={sBusy === 'unblock'} onPress={() => run('unblock', 'Unblocked.')} style={{ flex: 1 }} />
                : <Button label="Block" variant="ghost" icon="slash" onPress={() => setSheet('block')} style={{ flex: 1 }} testID="block-rider" />}
              <Button label="Report" variant="ghost" icon="flag" onPress={() => setSheet('report')} style={{ flex: 1 }} testID="report-rider" />
            </View>
          ) : null}
          {msg ? <Message tone={msg.ok ? 'ok' : 'error'} text={msg.text} /> : null}
          <Message text={sheet ? null : sErr} />
        </Panel>
        <View>
          <SectionTitle title="Garage" />
          {bikes.length === 0 ? <Panel><Body muted>No bikes listed yet.</Body></Panel> : bikes.map((b) => (
            <Panel key={b.id} style={{ flexDirection: 'row', gap: space['3'], alignItems: 'center', marginBottom: space['3'] }}>
              {b.photo_url ? <MediaImage uri={b.photo_url} style={{ width: M.emptyMark, height: M.emptyMark }} contentFit="cover" /> : <View style={{ width: M.emptyMark, height: M.emptyMark, backgroundColor: C.asphalt, alignItems: 'center', justifyContent: 'center' }}><Feather name="tool" size={M.icon} color={C.orange} /></View>}
              <View style={{ flex: 1 }}>
                <Heading level={3}>{b.nickname}</Heading>
                <Text style={s.hint}>{[b.year, b.make, b.model].filter(Boolean).join(' ')}</Text>
              </View>
              {b.bike_type ? <Chip small label={b.bike_type} /> : null}
            </Panel>
          ))}
        </View>
        <View style={{ gap: space['4'] }}>
          <Caps style={{ color: C.chalk }}>Recent rides</Caps>
          {rides.length === 0 ? <Panel><Body muted>No rides logged yet.</Body></Panel> : rides.map((r) => <RideCard key={r.id} ride={r} />)}
        </View>
      </ScrollView>
      <Sheet open={sheet !== null} onClose={() => { setSheet(null); setSErr(null); }} title={sheet === 'block' ? 'Block ' + rider.display_name + '?' : 'Report ' + rider.display_name} eyebrow="Safety">
        {sheet === 'block' ? (
          <>
            <Body muted>You will stop seeing each other in feeds, matches, suggestions, riders you passed and follows. They are not told.</Body>
            <Message text={sErr} />
            <Button label="Block rider" variant="danger" icon="slash" loading={sBusy === 'block'} onPress={() => run('block', 'Blocked.')} testID="block-confirm" />
          </>
        ) : (
          <>
            <Field label="What happened?" value={reason} onChangeText={setReason} multiline placeholder="Tell us briefly. Reports are private." testID="report-reason" />
            <Message text={sErr} />
            <Button label="Send report" variant="danger" icon="flag" loading={sBusy === 'report'} disabled={!reason.trim()} onPress={() => run('report', 'Report sent. Thanks for keeping riders safe.')} testID="report-confirm" />
          </>
        )}
        <Button label="Cancel" variant="ghost" onPress={() => setSheet(null)} />
      </Sheet>
    </View>
  );
}
