import { Feather } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Body, Button, Caps, Chip, Display, Field, LoadingBlock, Message, NeonTrace, Panel, ScreenTop, StatBlock, Stars, s, success, tick, warn, EmptyState } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { useStartRide } from '@/lib/usage';
import { fmtNum, isDemo } from '@/lib/geo';

const C = colors.dark;

export default function DeferredRoadDetailRoute() { return <Redirect href="/events" />; }

function RoadDetail() {
  const t = useColors();
  const { roadId } = useLocalSearchParams<{ roadId: string }>();
  const st = useRedline();
  const startRide = useStartRide();
  const { create } = useWrite();
  const [stars, setStars] = useState(5);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const road = st.roads.find((r) => r.id === roadId);
  if (st.isLoading) return <View style={s.screen}><ScreenTop back backLabel="Road library" /><View style={s.content}><LoadingBlock label="Loading road…" /></View></View>;
  if (!road) return <View style={s.screen}><ScreenTop back backLabel="Road library" /><View style={s.content}><EmptyState icon="map" title="Road not found" description="This road is no longer in the library." action={<Button label="Road library" onPress={() => router.navigate('/roads')} />} /></View></View>;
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
      <KeyboardAwareScrollViewCompat contentContainerStyle={s.content} bottomOffset={30}>
        <Caps color={t.primary}>{road.difficulty ?? 'Moderate'} · added by {road.added_by_name ?? 'a rider'}</Caps>
        <Display size={38}>{road.name.toUpperCase()}</Display>
        <View style={[s.row, { gap: 6 }]}><Feather name="map-pin" size={13} color={C.mutedForeground} /><Text style={s.hint}>{road.region}</Text>{isDemo(road) ? <Chip small label="Demo" /> : null}</View>
        <Button label="Ride this road" icon="navigation" size="lg" loading={startRide.checking} disabled={startRide.checking} onPress={() => { void startRide.start({ roadId: road.id, roadName: road.name }); }} testID="ride-this-road" />
        {startRide.error ? <View style={{ gap: 8 }}><Text style={s.hint}>{startRide.error}</Text><Button label="Retry" icon="refresh-cw" variant="outline" size="sm" onPress={() => { void startRide.start({ roadId: road.id, roadName: road.name }); }} /></View> : null}
        {road.photo_url ? <MediaImage uri={road.photo_url} style={{ height: 200 }} contentFit="cover" /> : null}
        <Panel style={{ gap: 14 }}>
          <NeonTrace points={road.trace} height={170} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <StatBlock label="Length" value={fmtNum(road.distance_mi ?? 0, 0)} unit="MI" accent size={20} />
            <StatBlock label="Season" value={road.best_season || '—'} size={13} />
            <StatBlock label="Rating" value={count ? avg.toFixed(1) + ' / 5' : 'New'} size={18} />
          </View>
        </Panel>
        <Panel style={{ gap: 10 }}>
          <Caps style={{ color: C.foreground }}>Why riders love it</Caps>
          <Body muted={!road.description}>{road.description || 'No description yet.'}</Body>
          {road.tags?.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{road.tags.map((g) => <Chip small key={g} label={g} />)}</View> : null}
        </Panel>
        <Panel glow style={{ gap: 12 }}>
          <Caps style={{ color: C.foreground }}>Rate this road</Caps>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityLabel={n + ' star'} hitSlop={4} onPress={() => { tick(); setStars(n); }} testID={'star-' + n}>
                <Feather name="star" size={30} color={n <= stars ? C.warning : C.border} />
              </Pressable>
            ))}
          </View>
          <Field value={note} onChangeText={setNote} multiline placeholder="What should other riders know?" testID="rating-note" />
          <Message text={err} />
          <Button label={busy ? 'Saving…' : st.uid ? 'Post rating' : 'Sign in to rate'} icon="star" onPress={post} loading={busy} testID="post-rating" />
        </Panel>
        <Panel style={{ gap: 12 }}>
          <Caps style={{ color: C.foreground }}>Rider notes ({notes.length})</Caps>
          {notes.length === 0 ? <Body muted>No notes yet. Be the first to call out the good bits.</Body> : notes.map((n) => (
            <View key={n.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}>
              <View style={[s.row, { gap: 8 }]}><Text style={s.caps}>{n.rider_name ?? 'Rider'}</Text><Stars value={n.stars} size={12} /></View>
              {n.comment ? <Body>{n.comment}</Body> : null}
            </View>
          ))}
        </Panel>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
