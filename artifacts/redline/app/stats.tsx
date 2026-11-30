import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, radii, s, space, T } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, StatBlock, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, ScreenTop, SignInCTA, content } from '@/components/ui';
import { useRedline } from '@/lib/data';
import { fmtNum } from '@/lib/geo';
import { formatRideTime, formatSpeed } from '@/lib/ride-metrics';
import { trCount } from '@/lib/localization/runtime';
import { statPeriodLabel, statPeriods, type StatsMode } from '@/lib/stat-periods';
import { getGetPersonalStatsQueryKey, useGetPersonalStats } from '@workspace/api-client-react';
import { convertDisplayMeasurement, tr, useLocaleSnapshot } from '@/lib/localization/runtime';


export default function Stats() {
  const locale = useLocaleSnapshot();
  const st = useRedline();
  const rideQ = useGetPersonalStats({ query: {
    queryKey: [...getGetPersonalStatsQueryKey(), st.uid ?? 'guest'],
    enabled: !!st.uid, staleTime: 15000, refetchOnWindowFocus: true,
  } });
  const { refetch } = rideQ;
  useFocusEffect(useCallback(() => { if (st.uid) void refetch(); }, [st.uid, refetch]));
  const stats = !rideQ.isError && rideQ.data?.owner_id === st.uid ? rideQ.data : undefined;
  const [mode, setMode] = useState<StatsMode>('month');
  const [selected, setSelected] = useState<Partial<Record<StatsMode, string>>>({});
  const periods = (mode === 'month' ? stats?.months : stats?.seasons) ?? [];
  const months = statPeriods(periods.map(p => ({ ride_date: p.key })), mode);
  const sel = months.includes(selected[mode] ?? '') ? selected[mode]! : months[0];
  const setSel = (value: string) => setSelected(old => ({ ...old, [mode]: value }));
  const monthLabel = (value: string) => statPeriodLabel(value, mode);
  const monthShort = (value: string) => statPeriodLabel(value, mode, true);
  const period = periods.find(p => p.key === sel);
  const miles = period?.distance_mi ?? 0;
  const minutes = period?.duration_min ?? 0;
  const avg = period?.average_mph ?? null;
  const longest = period?.longest;
  const chart = months.slice(0, mode === 'month' ? 6 : 4).reverse().map((m) => ({ m, miles: periods.find(p => p.key === m)?.distance_mi ?? 0 }));
  const maxChart = Math.max(1, ...chart.map((c) => c.miles));
  const allMiles = stats?.distance_mi ?? 0;
  const types = period?.ride_types ?? [];
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Home" />
      <ScrollView contentContainerStyle={content}>
        <PageHeader eyebrow="Personal Stats" title="Your Riding Stats" description="Explore your miles, time and pace month by month or season by season. Only you can see this page." />
        {st.uid ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
          <Chip label="Month by Month" active={mode === 'month'} onPress={() => setMode('month')} testID="stats-month" />
          <Chip label="Season by Season" active={mode === 'season'} onPress={() => setMode('season')} testID="stats-season" />
        </View> : null}
        {st.isError ? <ErrorState error={st.error} onRetry={() => st.refetch()} /> : st.isLoading || (st.uid && rideQ.isLoading) ? <LoadingBlock label="Reading your riding stats…" /> : !st.uid ? <SignInCTA /> : rideQ.isError || !stats ? <ErrorState error={rideQ.error} onRetry={() => { void rideQ.refetch(); }} /> : stats.ride_count === 0 ? (
          <EmptyState icon="bar-chart-2" title="No miles yet" description="Record your first ride and your monthly and seasonal stats will start building here." action={<Button label="Record a ride" icon="radio" onPress={() => router.navigate('/record')} />} />
        ) : (
          <>
            {mode === 'season' ? <Body muted>Winter: Dec–Feb · Spring: Mar–May · Summer: Jun–Aug · Fall: Sep–Nov. Winter spans both calendar years.</Body> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: space['2'] }}>{months.map((m) => <Chip key={m} label={monthLabel(m)} active={m === sel} onPress={() => setSel(m)} />)}</ScrollView>
            <Panel glow style={{ gap: space['4'] }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}><Heading level={3}>{monthLabel(sel)}</Heading><Caps>{trCount('rides', period?.ride_count ?? 0)}</Caps></View>
              <View style={{ flexDirection: 'row', gap: space['2'] }}>
                <StatBlock label="Distance" value={fmtNum(miles, 1)} unit="mi" accent size={M.rideStat} />
                <StatBlock label="Time" value={formatRideTime(minutes)} size={M.rideStat} />
              </View>
              <View style={{ flexDirection: 'row', gap: space['2'] }}>
                <StatBlock label="Avg" value={formatSpeed(avg)} unit="mph" size={M.rideStat} />
                <StatBlock label="Longest" value={fmtNum(longest?.distance_mi ?? 0, 1)} unit="mi" size={M.rideStat} />
              </View>
              {longest ? <Text style={s.hint}>Biggest day: {longest.title}</Text> : null}
              <Text style={s.hint}>Average = total distance ÷ total recording time, using rides with distance and a nonzero duration. Stops count; manual pauses do not.</Text>
            </Panel>
            <Panel style={{ gap: space['3'] }}>
              <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: space['2'] }]}><Caps style={{ color: C.chalk }}>{mode === 'month' ? 'Recent Months' : 'Recent Seasons'}</Caps><Text><Mono size={T.h3.size} accent>{fmtNum(allMiles, 1)}</Mono><Text style={s.unit}> mi total</Text></Text></View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: M.mapHeight, gap: space['3'] }}>
                {chart.map((c) => (
                  <View key={c.m} style={{ flex: 1, alignItems: 'center', gap: space['2'], justifyContent: 'flex-end', height: '100%' }}>
                    <Text style={[s.hint, s.mono]}>{fmtNum(convertDisplayMeasurement(c.miles, 'mi', locale.units), 1)}</Text>
                    <View style={{ width: '100%', height: Math.max(3, (c.miles / maxChart) * (M.mapHeight - M.touch)), borderRadius: radii.control, backgroundColor: c.m === sel ? C.teal : C.border }} />
                    <Text style={[s.caps, { color: c.m === sel ? C.chalk : C.muted }]}>{monthShort(c.m)}</Text>
                  </View>
                ))}
              </View>
            </Panel>
            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>By ride type</Caps>
              {types.length === 0 ? <Body muted>No rides logged in {monthLabel(sel)}.</Body> : types.map(({ ride_type: ty, distance_mi: mi }) => (
                <View key={ty} style={{ gap: space['1'] }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.body}>{tr(ty)}</Text><Text><Mono size={T.h3.size}>{fmtNum(mi, 1)}</Mono><Text style={s.unit}> mi</Text></Text></View>
                  <View style={{ height: space['1'], backgroundColor: C.border, borderRadius: radii.pill, overflow: 'hidden' }}><View style={{ height: space['1'], width: Math.max(4, miles ? (mi / miles) * 100 : 0) + '%', backgroundColor: C.teal, borderRadius: radii.pill }} /></View>
                </View>
              ))}
            </Panel>
          </>
        )}
      </ScrollView>
    </View>
  );
}
