import { Feather } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { RoadForm } from '@/components/forms';
import { Button, Caps, Chip, Display, EmptyState, ErrorState, LoadingBlock, Mono, NeonTrace, PageHeader, Panel, ScreenTop, s } from '@/components/ui';
import colors, { FONTS } from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useRedline } from '@/lib/data';
import { fmtNum, isDemo } from '@/lib/geo';
import { DIFFICULTIES, type Road } from '@/lib/types';

const C = colors.dark;
export const diffColor = (d?: string) => (d === 'Expert' ? C.destructive : d === 'Challenging' ? C.warning : d === 'Easy' ? C.chart3 : C.mutedForeground);
export const ratingText = (r: Road) => ((r.rating_count ?? 0) > 0 ? ((r.rating_sum ?? 0) / (r.rating_count ?? 1)).toFixed(1) : null);

function RoadCard({ road }: { road: Road }) {
  const t = useColors();
  const rating = ratingText(road);
  return (
    <Panel padded={false} onPress={() => router.push({ pathname: '/roads/[roadId]', params: { roadId: road.id } })} testID={'road-' + road.id}>
      <View style={{ height: 150, margin: 1, overflow: 'hidden' }}>
        {road.photo_url ? <MediaImage uri={road.photo_url} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.55 }} contentFit="cover" /> : null}
        <View style={{ opacity: road.photo_url ? 0.9 : 1 }}><NeonTrace points={road.trace} height={150} /></View>
        <View style={{ position: 'absolute', top: 10, left: 10, flexDirection: 'row', gap: 6 }}>
          <View style={{ borderWidth: 1, borderColor: diffColor(road.difficulty), backgroundColor: C.scrim, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={[s.caps, { color: diffColor(road.difficulty), fontSize: 10 }]}>{road.difficulty ?? 'Moderate'}</Text>
          </View>
          {isDemo(road) ? <Chip small label="Demo" /> : null}
        </View>
      </View>
      <View style={{ padding: 14, gap: 4 }}>
        <Display size={22}>{road.name}</Display>
        <View style={[s.row, { gap: 6 }]}><Feather name="map-pin" size={12} color={C.mutedForeground} /><Text style={s.hint}>{road.region}</Text></View>
        <View style={[s.row, { justifyContent: 'space-between', marginTop: 6 }]}>
          <Mono size={16} accent>{fmtNum(road.distance_mi ?? 0, 0)} MI</Mono>
          <View style={[s.row, { gap: 4 }]}>
            <Feather name="star" size={13} color={rating ? C.warning : C.mutedForeground} />
            <Text style={[s.caps, { color: rating ? C.foreground : t.primary }]}>{rating ? rating + ' (' + road.rating_count + ')' : 'New'}</Text>
          </View>
        </View>
      </View>
    </Panel>
  );
}

// Roads are deferred. Keep the implementation/data for the later phase; old links go to Events.
export default function DeferredRoadsRoute() { return <Redirect href="/events" />; }

function Roads() {
  const t = useColors();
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
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl tintColor={t.primary} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 14 }}>
            <PageHeader eyebrow="Road library" title="Great roads, shared" description="Twisties, sweepers and coffee-stop loops your fellow riders swear by."
              actions={<Button label="Share a road" icon="plus" size="sm" onPress={() => (st.uid ? setOpen(true) : router.push('/login'))} testID="share-road" />} />
            <Panel onPress={() => router.push('/discovery')} testID="open-discovery" style={[s.row, { gap: 10 }]}>
              <Feather name="map" size={16} color={t.primary} />
              <View style={{ flex: 1 }}><Caps style={{ color: C.foreground }}>Road discovery</Caps><Text style={s.hint}>See which streets near you you've ridden.</Text></View>
              <Feather name="chevron-right" size={16} color={C.mutedForeground} />
            </Panel>
            <View style={[s.row, s.input, { gap: 8 }]}>
              <Feather name="search" size={16} color={C.mutedForeground} />
              <TextInput testID="road-search" value={q} onChangeText={setQ} placeholder="Search roads, regions or tags" placeholderTextColor={C.mutedForeground} selectionColor={t.primary}
                style={{ flex: 1, color: C.foreground, fontFamily: FONTS.body, fontSize: 15, paddingVertical: 10 }} />
              {q ? <Feather name="x" size={16} color={C.mutedForeground} onPress={() => setQ('')} /> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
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
