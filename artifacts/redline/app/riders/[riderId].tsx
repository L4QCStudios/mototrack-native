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
import { Avatar, ScreenTop, content } from '@/components/ui';
import { sendCrewRequest } from '@/lib/crew';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { isDemo } from '@/lib/geo';


export default function RiderProfile() {
  const { riderId } = useLocalSearchParams<{ riderId: string }>();
  const st = useRedline();
  const { create } = useWrite();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // riderId may be a Rider.id or a user id (created_by_id)
  const rider = st.riders.find((r) => r.id === riderId) ?? st.riderByUser.get(riderId) ?? null;
  if (st.isLoading) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={content}><LoadingBlock label="Loading rider…" /></View></View>;
  if (!rider) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={content}><EmptyState icon="user-x" title="Rider not found" description="This profile isn't available." /></View></View>;
  const uid = rider.created_by_id;
  const isMe = uid === st.uid;
  const rel = st.relation(uid);
  const bikes = st.bikes.filter((b) => b.created_by_id === uid);
  const rides = st.rides.filter((r) => r.created_by_id === uid).slice(0, 6);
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
          {msg ? <Message tone={msg.ok ? 'ok' : 'error'} text={msg.text} /> : null}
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
    </View>
  );
}
