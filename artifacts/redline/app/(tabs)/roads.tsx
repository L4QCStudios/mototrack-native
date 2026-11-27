import { Feather } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { RoadForm } from '@/components/forms';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { NeonTrace } from '@workspace/mototrack-ui/components/native/route-preview';
import { C, FONTS, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, ScreenTop, content } from '@/components/ui';
import { useRedline } from '@/lib/data';
import { fmtNum, isDemo } from '@/lib/geo';
import { DIFFICULTIES, type Road } from '@/lib/types';

export const diffColor = (d?: string) => (d === 'Expert' ? C.danger : d === 'Challenging' ? C.warning : d === 'Easy' ? C.teal : C.muted);
export const ratingText = (r: Road) => ((r.rating_count ?? 0) > 0 ? ((r.rating_sum ?? 0) / (r.rating_count ?? 1)).toFixed(1) : null);

function RoadCard({ road }: { road: Road }) {
  const rating = ratingText(road);
  return (
    <Panel padded={false} onPress={() => router.push({ pathname: '/roads/[roadId]', params: { roadId: road.id } })} testID={'road-' + road.id}>
      <View style={{ height: M.mapHeight, margin: space['1'], overflow: 'hidden' }}>
        {road.photo_url ? <MediaImage uri={road.photo_url} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.55 }} contentFit="cover" /> : null}
        <View style={{ opacity: road.photo_url ? 0.9 : 1 }}><NeonTrace points={road.trace} height={M.mapHeight} /></View>
        <View style={{ position: 'absolute', top: space['2'], left: space['2'], flexDirection: 'row', gap: space['2'] }}>
          <View style={{ borderWidth: M.border, borderColor: diffColor(road.difficulty), backgroundColor: C.scrim, paddingHorizontal: space['2'], paddingVertical: space['1'] }}>
            <Text style={[s.caps, { color: diffColor(road.difficulty) }]}>{road.difficulty ?? 'Moderate'}</Text>
          </View>
          {isDemo(road) ? <Chip small label="Demo" /> : null}
        </View>
      </View>
      <View style={{ padding: space['4'], gap: space['1'] }}>
        <Heading level={3}>{road.name}</Heading>
        <View style={[s.row, { gap: space['2'] }]}><Feather name="map-pin" size={M.icon} color={C.muted} /><Text style={s.hint}>{road.region}</Text></View>
        <View style={[s.row, { justifyContent: 'space-between', marginTop: space['2'] }]}>
          <Text><Mono size={T.h3.size} accent>{fmtNum(road.distance_mi ?? 0, 0)}</Mono><Text style={s.unit}> mi</Text></Text>
          <View style={[s.row, { gap: space['1'] }]}>
            <Feather name="star" size={M.icon} color={rating ? C.warning : C.muted} />
            <Text style={[s.caps, { color: rating ? C.chalk : C.orange }]}>{rating ? rating + ' (' + road.rating_count + ')' : 'New'}</Text>
          </View>
        </View>
      </View>
    </Panel>
  );
}

// Roads are deferred. Keep the implementation/data for the later phase; old links go to Events.
export default function DeferredRoadsRoute() { return <Redirect href="/events" />; }

function Roads() {
  const st = useRedline();
  const [q, setQ] = useState('');
  const [diff, setDiff] = useState<string>('All');
  const [open, setOpen] = useState(false);
  const needle = q.trim().toLowerCase();
  const list = st.roads.slice(0, 80).filter((r) =>
    (diff === 'All' || r.difficulty === diff) &&
    (!needle || [r.name, r.region, ...(r.tags ?? [])].join(' ').toLowerCase().includes(needle)));
  return (
    <View style={s.screen}>
      <ScreenTop brand right={<TopActions />} />
      <FlatList
        style={{ flex: 1 }}
        data={st.isLoading ? [] : list}
        keyExtractor={(r) => r.id}
        contentContainerStyle={content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl tintColor={C.orange} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}
        ItemSeparatorComponent={() => <View style={{ height: space['3'] }} />}
        ListHeaderComponent={
          <View style={{ gap: space['3'], marginBottom: space['4'] }}>
            <PageHeader eyebrow="Road library" title="Great roads, shared" description="Twisties, sweepers and coffee-stop loops your fellow riders swear by."
              actions={<Button label="Share a road" icon="plus" size="sm" onPress={() => (st.uid ? setOpen(true) : router.push('/login'))} testID="share-road" />} />
            <Panel onPress={() => router.push('/discovery')} testID="open-discovery" style={[s.row, { gap: space['3'] }]}>
              <Feather name="map" size={M.icon} color={C.orange} />
              <View style={{ flex: 1 }}><Caps style={{ color: C.chalk }}>Road discovery</Caps><Text style={s.hint}>See which streets near you you've ridden.</Text></View>
              <Feather name="chevron-right" size={M.icon} color={C.muted} />
            </Panel>
            <View style={[s.row, s.input, { gap: space['2'] }]}>
              <Feather name="search" size={M.icon} color={C.muted} />
              <TextInput testID="road-search" value={q} onChangeText={setQ} placeholder="Search roads, regions or tags" placeholderTextColor={C.muted} selectionColor={C.orange}
                style={{ flex: 1, color: C.chalk, fontFamily: FONTS.body, fontSize: T.body.size, paddingVertical: space['3'] }} />
              {q ? <Feather name="x" size={M.icon} color={C.muted} onPress={() => setQ('')} /> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
              {['All', ...DIFFICULTIES].map((d) => <Chip key={d} label={d} active={diff === d} onPress={() => setDiff(d)} />)}
            </View>
            <Caps>{list.length} roads</Caps>
            {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : null}
            {st.isLoading ? <LoadingBlock label="Loading roads…" /> : null}
          </View>
        }
        renderItem={({ item }) => <RoadCard road={item} />}
        ListEmptyComponent={st.isLoading || st.isError ? undefined : (
          <EmptyState icon="map" title={needle || diff !== 'All' ? 'No roads match' : 'No roads shared yet'}
            description={needle || diff !== 'All' ? 'Try a different search or difficulty.' : 'Know a road worth the detour? Share it with the crew.'}
            action={<Button label="Share a road" icon="plus" onPress={() => (st.uid ? setOpen(true) : router.push('/login'))} />} />
        )}
      />
      <RoadForm open={open} onClose={() => setOpen(false)} />
    </View>
  );
}
