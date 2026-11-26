import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { RideCard } from '@/components/rides';
import {
  Avatar, Body, Button, Caps, Chip, EmptyState, ErrorState, LoadingBlock, Mono, PageHeader, Panel, ScreenTop, SignInCTA, s, success,
} from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { NoticeBar, UsageMeter, AdBanner } from '@/components/usage';
import { useRedline, useWrite } from '@/lib/data';
import { useStartRide } from '@/lib/usage';
import { daysAgoISO, fmtNum } from '@/lib/geo';

const C = colors.dark;
type Scope = 'crew' | 'all' | 'mine';

export default function Feed() {
  const t = useColors();
  const st = useRedline();
  const startRide = useStartRide();
  const { update, remove } = useWrite();
  const [scopeSel, setScopeSel] = useState<Scope>('crew');
  const scopeKey = st.uid ? 'redline.feedScope.' + st.uid : null;
  useEffect(() => {
    if (!scopeKey) return;
    let live = true;
    AsyncStorage.getItem(scopeKey).then((v) => { if (live && (v === 'crew' || v === 'all' || v === 'mine')) setScopeSel(v); }).catch(() => {});
    return () => { live = false; };
  }, [scopeKey]);
  const setScope = (v: Scope) => { setScopeSel(v); if (scopeKey) AsyncStorage.setItem(scopeKey, v).catch(() => {}); };
  const scope: Scope = st.uid ? scopeSel : 'all';
  const ids = new Set([...st.crewIds, st.uid ?? '']);
  const vis = (r: { visibility?: string }) => r.visibility ?? 'public';
  const scoped = scope === 'mine' ? st.myRides
    : scope === 'crew' ? st.rides.filter((r) => r.created_by_id === st.uid || (ids.has(r.created_by_id) && vis(r) !== 'private'))
    : st.rides.filter((r) => vis(r) === 'public');
  const rides = st.isError ? [] : scoped.slice(0, 20);
  const week = daysAgoISO(6);
  const board = Array.from(
    st.rides.filter((r) => ids.has(r.created_by_id) && (r.ride_date || '') >= week)
      .reduce((m, r) => m.set(r.created_by_id, (m.get(r.created_by_id) ?? 0) + (r.distance_mi ?? 0)), new Map<string, number>()),
  ).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxBoard = board[0]?.[1] ?? 1;

  const header = (
    <View style={{ gap: 14 }}>
      <PageHeader eyebrow="Crew feed" title="Rides from your people" description="Cheers, not leaderboards. Every ride counts, whatever the pace."
        actions={<Button label="Find riders" icon="search" size="sm" variant="outline" onPress={() => router.push('/friends')} />} />
      {!st.uid ? <SignInCTA text="Sign in to see your crew" /> : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="My crew" active={scope === 'crew'} onPress={() => setScope('crew')} testID="scope-crew" />
          <Chip label="All riders" active={scope === 'all'} onPress={() => setScope('all')} testID="scope-all" />
          <Chip label="My rides" active={scope === 'mine'} onPress={() => setScope('mine')} testID="scope-mine" />
        </View>
      )}
      {st.uid && st.pendingIn.length > 0 ? (
        <Panel glow style={{ gap: 10 }}>
          <Caps style={{ color: C.foreground }}>Crew requests</Caps>
          {st.pendingIn.map((f) => (
            <View key={f.id} style={s.row}>
              <Avatar name={f.requester_name} url={f.requester_avatar} size={32} />
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{f.requester_name ?? 'Rider'}</Text>
              <Button size="sm" label="Accept" onPress={async () => { await update('Friendship', f.id, { status: 'accepted' }); success(); }} />
              <Button size="sm" label="Later" variant="outline" onPress={() => remove('Friendship', f.id)} />
            </View>
          ))}
        </Panel>
      ) : null}
      <NoticeBar />
      {st.uid && scope === 'mine' ? <UsageMeter /> : null}
      {startRide.error ? <Body muted>{startRide.error}</Body> : null}
      {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : null}
      {st.isLoading ? <LoadingBlock label="Loading rides…" /> : null}
    </View>
  );

  const footer = st.isLoading || st.isError ? undefined : (
    <View style={{ gap: 14, marginTop: 14 }}>
      <Panel style={{ gap: 10 }}>
        <Caps style={{ color: C.foreground }}>Miles this week</Caps>
        {!st.uid ? <Body muted>Sign in to see your crew's week.</Body> : board.length === 0 ? <Body muted>No miles logged in the last 7 days. Be the one who kicks it off.</Body> : board.map(([uid, mi]) => {
          const r = st.riderByUser.get(uid);
          return (
            <View key={uid} style={{ gap: 4 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={s.body}>{uid === st.uid ? 'You' : r?.display_name ?? 'Rider'}</Text>
                <Mono size={14} accent={uid === st.uid}>{fmtNum(mi, 1)} MI</Mono>
              </View>
              <View style={{ height: 4, backgroundColor: C.secondary }}><View style={{ height: 4, width: Math.max(4, (mi / maxBoard) * 100) + '%', backgroundColor: t.primary }} /></View>
            </View>
          );
        })}
      </Panel>
      <Panel style={{ gap: 10 }} onPress={() => router.push('/friends')}>
        <Caps style={{ color: C.foreground }}>Crew</Caps>
        <Body>{st.crewIds.length} riders in your crew</Body>
        <Caps color={t.primary}>Add riders by QR or code</Caps>
      </Panel>
      <AdBanner />
    </View>
  );

  return (
    <View style={s.screen}>
      <ScreenTop brand right={<TopActions />} />
      <FlatList
        style={{ flex: 1 }}
        data={st.isLoading ? [] : rides}
        keyExtractor={(r) => r.id}
        contentContainerStyle={s.content}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        refreshControl={<RefreshControl tintColor={t.primary} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        renderItem={({ item }) => <RideCard ride={item} />}
        ListEmptyComponent={st.isLoading || st.isError ? undefined : (
          <EmptyState icon="wind" title="No rides here yet"
            description={scope === 'crew' ? 'Add a few riders to your crew, or log your own ride and start the feed.' : scope === 'all' ? 'No public rides yet. Share one publicly and it lands here for every rider.' : 'Log a ride and it will show up right here.'}
            action={<Button label="Record a ride" icon="radio" loading={startRide.checking} disabled={startRide.checking} onPress={() => { void startRide.start(); }} />} />
        )}
      />
    </View>
  );
}
