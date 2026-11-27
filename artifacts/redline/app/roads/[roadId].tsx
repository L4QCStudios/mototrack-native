import { Feather } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, tick, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Stars } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { NeonTrace } from '@workspace/mototrack-ui/components/native/route-preview';
import { C, M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop, content } from '@/components/ui';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { useStartRide } from '@/lib/usage';
import { fmtNum, isDemo } from '@/lib/geo';


export default function DeferredRoadDetailRoute() { return <Redirect href="/events" />; }

function RoadDetail() {
  const { roadId } = useLocalSearchParams<{ roadId: string }>();
  const st = useRedline();
  const startRide = useStartRide();
  const { create } = useWrite();
  const [stars, setStars] = useState(5);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const road = st.roads.find((r) => r.id === roadId);
  if (st.isLoading) return <View style={s.screen}><ScreenTop back backLabel="Road library" /><View style={content}><LoadingBlock label="Loading road…" /></View></View>;
  if (!road) return <View style={s.screen}><ScreenTop back backLabel="Road library" /><View style={content}><EmptyState icon="map" title="Road not found" description="This road is no longer in the library." action={<Button label="Road library" onPress={() => router.navigate('/roads')} />} /></View></View>;
  const notes = st.ratings.filter((r) => r.road_id === road.id);
  const count = road.rating_count ?? 0;
  const avg = count > 0 ? (road.rating_sum ?? 0) / count : 0;
  const post = async () => {
    if (!st.uid) { router.push('/login'); return; }
    setBusy(true); setErr(null);
    try {
      await create('RoadRating', { road_id: road.id, stars, comment: note.trim(), rider_name: st.me?.display_name ?? 'Rider' });
      setNote(''); success();
    } catch (e) { setErr(errMsg(e, 'Could not post that rating.')); warn(); } finally { setBusy(false); }
  };
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Road library" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <Caps>{road.difficulty ?? 'Moderate'} · added by {road.added_by_name ?? 'a rider'}</Caps>
        <Heading level={1}>{road.name}</Heading>
        <View style={[s.row, { gap: space['2'] }]}><Feather name="map-pin" size={M.icon} color={C.muted} /><Text style={s.hint}>{road.region}</Text>{isDemo(road) ? <Chip small label="Demo" /> : null}</View>
        <Button label="Ride this road" icon="navigation" size="lg" loading={startRide.checking} disabled={startRide.checking} onPress={() => { void startRide.start({ roadId: road.id, roadName: road.name }); }} testID="ride-this-road" />
        {startRide.error ? <View style={{ gap: space['2'] }}><Text style={s.hint}>{startRide.error}</Text><Button label="Retry" icon="refresh-cw" variant="outline" size="sm" onPress={() => { void startRide.start({ roadId: road.id, roadName: road.name }); }} /></View> : null}
        {road.photo_url ? <MediaImage uri={road.photo_url} style={{ height: M.mapHeight }} contentFit="cover" /> : null}
        <Panel style={{ gap: space['4'] }}>
          <NeonTrace points={road.trace} height={M.mapHeight} />
          <View style={{ flexDirection: 'row', gap: space['2'] }}>
            <StatBlock label="Length" value={fmtNum(road.distance_mi ?? 0, 0)} unit="mi" accent size={M.rideStat} />
            <StatBlock label="Season" value={road.best_season || '—'} size={M.rideStat} />
            <StatBlock label="Rating" value={count ? avg.toFixed(1) + ' / 5' : 'New'} size={M.rideStat} />
          </View>
        </Panel>
        <Panel style={{ gap: space['3'] }}>
          <Caps style={{ color: C.chalk }}>Why riders love it</Caps>
          <Body muted={!road.description}>{road.description || 'No description yet.'}</Body>
          {road.tags?.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>{road.tags.map((g) => <Chip small key={g} label={g} />)}</View> : null}
        </Panel>
        <Panel glow style={{ gap: space['3'] }}>
          <Caps style={{ color: C.chalk }}>Rate this road</Caps>
          <View style={{ flexDirection: 'row' }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityLabel={n + ' star'} onPress={() => { tick(); setStars(n); }} testID={'star-' + n} accessibilityRole="button" accessibilityState={{ selected: n <= stars }} style={{ width: M.touch, height: M.touch, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="star" size={M.icon} color={n <= stars ? C.warning : C.border} />
              </Pressable>
            ))}
          </View>
          <Field value={note} onChangeText={setNote} multiline placeholder="What should other riders know?" testID="rating-note" />
          <Message text={err} />
          <Button label={busy ? 'Saving…' : st.uid ? 'Post rating' : 'Sign in to rate'} icon="star" onPress={post} loading={busy} testID="post-rating" />
        </Panel>
        <Panel style={{ gap: space['3'] }}>
          <Caps style={{ color: C.chalk }}>Rider notes ({notes.length})</Caps>
          {notes.length === 0 ? <Body muted>No notes yet. Be the first to call out the good bits.</Body> : notes.map((n) => (
            <View key={n.id} style={{ gap: space['1'], borderTopWidth: M.border, borderTopColor: C.border, paddingTop: space['3'] }}>
              <View style={[s.row, { gap: space['2'] }]}><Text style={s.caps}>{n.rider_name ?? 'Rider'}</Text><Stars value={n.stars} size={M.icon} /></View>
              {n.comment ? <Body>{n.comment}</Body> : null}
            </View>
          ))}
        </Panel>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
