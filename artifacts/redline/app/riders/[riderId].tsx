import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { MediaImage } from '@/components/media';
import { PublicAchievements } from '@/components/discovery';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { RideCard } from '@/components/rides';
import { Avatar, Body, Button, Caps, Chip, Display, EmptyState, LoadingBlock, Message, Mono, Panel, ScreenTop, SectionTitle, s, success, warn } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { sendCrewRequest } from '@/lib/crew';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { isDemo } from '@/lib/geo';

const C = colors.dark;

export default function RiderProfile() {
  const t = useColors();
  const { riderId } = useLocalSearchParams<{ riderId: string }>();
  const st = useRedline();
  const { create } = useWrite();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // riderId may be a Rider.id or a user id (created_by_id)
  const rider = st.riders.find((r) => r.id === riderId) ?? st.riderByUser.get(riderId) ?? null;
  if (st.isLoading) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={s.content}><LoadingBlock label="Loading rider…" /></View></View>;
  if (!rider) return <View style={s.screen}><ScreenTop back backLabel="Crew" /><View style={s.content}><EmptyState icon="user-x" title="Rider not found" description="This profile isn't available." /></View></View>;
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
      <ScrollView contentContainerStyle={s.content}>
        <Panel glow style={{ gap: 12 }}>
          <View style={[s.row, { gap: 14 }]}>
            <Avatar name={rider.display_name} url={rider.avatar_url} size={72} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display size={28}>{rider.display_name}</Display>
              {rider.handle ? <Mono size={13} accent>@{rider.handle}</Mono> : null}
              {rider.region ? <Text style={s.hint}>{rider.region}</Text> : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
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
        <PublicAchievements riderId={rider.id} />
        <View>
          <SectionTitle title="Garage" />
          {bikes.length === 0 ? <Panel><Body muted>No bikes listed yet.</Body></Panel> : bikes.map((b) => (
            <Panel key={b.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 10 }}>
              {b.photo_url ? <MediaImage uri={b.photo_url} style={{ width: 64, height: 64 }} contentFit="cover" /> : <View style={{ width: 64, height: 64, backgroundColor: C.background, alignItems: 'center', justifyContent: 'center' }}><Feather name="tool" size={20} color={t.primary} /></View>}
              <View style={{ flex: 1 }}>
                <Display size={18}>{b.nickname}</Display>
                <Text style={s.hint}>{[b.year, b.make, b.model].filter(Boolean).join(' ')}</Text>
              </View>
              {b.bike_type ? <Chip small label={b.bike_type} /> : null}
            </Panel>
          ))}
        </View>
        <View style={{ gap: 14 }}>
          <Caps style={{ color: C.foreground, fontSize: 12 }}>Recent rides</Caps>
          {rides.length === 0 ? <Panel><Body muted>No rides logged yet.</Body></Panel> : rides.map((r) => <RideCard key={r.id} ride={r} />)}
        </View>
      </ScrollView>
    </View>
  );
}
