import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Body, Button, Caps, Chip, Display, EmptyState, LoadingBlock, Mono, PageHeader, Panel, ScreenTop, SignInCTA, StatBlock, s } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useRedline } from '@/lib/data';
import { duration, fmtNum, lastMonths, monthLabel, monthShort } from '@/lib/geo';

const C = colors.dark;

export default function Stats() {
  const t = useColors();
  const st = useRedline();
  const months = lastMonths(6);
  const [sel, setSel] = useState(months[0]);
  const rides = st.myRides.slice(0, 300);
  const key = (r: (typeof rides)[number]) => (r.ride_date || r.created_date || '').slice(0, 7);
  const inMonth = rides.filter((r) => key(r) === sel);
  const miles = inMonth.reduce((a, r) => a + (r.distance_mi ?? 0), 0);
  const minutes = inMonth.reduce((a, r) => a + (r.duration_min ?? 0), 0);
  const avg = inMonth.length ? inMonth.reduce((a, r) => a + (r.avg_speed_mph ?? 0), 0) / inMonth.length : 0;
  const longest = inMonth.reduce<(typeof rides)[number] | null>((m, r) => (!m || (r.distance_mi ?? 0) > (m.distance_mi ?? 0) ? r : m), null);
  const chart = [...months].reverse().map((m) => ({ m, miles: Math.round(rides.filter((r) => key(r) === m).reduce((a, r) => a + (r.distance_mi ?? 0), 0)) }));
  const maxChart = Math.max(1, ...chart.map((c) => c.miles));
  const allMiles = rides.reduce((a, r) => a + (r.distance_mi ?? 0), 0);
  const types = Array.from(inMonth.reduce((m, r) => m.set(r.ride_type ?? 'Other', (m.get(r.ride_type ?? 'Other') ?? 0) + (r.distance_mi ?? 0)), new Map<string, number>())).sort((a, b) => b[1] - a[1]);
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Home" />
      <ScrollView contentContainerStyle={s.content}>
        <PageHeader eyebrow="Personal stats" title="Your season" description="Month-by-month miles, time and pace from the rides you log. Only you can see this page." />
        {st.isLoading ? <LoadingBlock label="Reading your season…" /> : !st.uid ? <SignInCTA /> : rides.length === 0 ? (
          <EmptyState icon="bar-chart-2" title="No miles yet" description="Record your first ride and your monthly stats will start building here." action={<Button label="Record a ride" icon="radio" onPress={() => router.navigate('/record')} />} />
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{months.map((m) => <Chip key={m} label={monthShort(m)} active={m === sel} onPress={() => setSel(m)} />)}</View>
            <Panel glow style={{ gap: 14 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}><Display size={24}>{monthLabel(sel).toUpperCase()}</Display><Caps>{inMonth.length} rides</Caps></View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <StatBlock label="Miles" value={fmtNum(miles, 0)} accent size={24} />
                <StatBlock label="Time" value={duration(minutes)} size={18} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <StatBlock label="Avg" value={Math.round(avg)} unit="MPH" size={20} />
                <StatBlock label="Longest" value={fmtNum(longest?.distance_mi ?? 0, 1)} unit="MI" size={20} />
              </View>
              {longest ? <Text style={s.hint}>Biggest day: {longest.title}</Text> : null}
            </Panel>
            <Panel style={{ gap: 12 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}><Caps style={{ color: C.foreground }}>Last 6 months</Caps><Mono size={13} accent>{fmtNum(allMiles, 0)} mi all time</Mono></View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 10 }}>
                {chart.map((c) => (
                  <View key={c.m} style={{ flex: 1, alignItems: 'center', gap: 6, justifyContent: 'flex-end', height: '100%' }}>
                    <Text style={[s.unit, { fontSize: 10 }]}>{c.miles}</Text>
                    <View style={{ width: '100%', height: Math.max(3, (c.miles / maxChart) * 110), backgroundColor: c.m === sel ? t.primary : t.primary + '44' }} />
                    <Text style={[s.caps, { fontSize: 10, color: c.m === sel ? t.primary : C.mutedForeground }]}>{monthShort(c.m)}</Text>
                  </View>
                ))}
              </View>
            </Panel>
            <Panel style={{ gap: 12 }}>
              <Caps style={{ color: C.foreground }}>By ride type</Caps>
              {types.length === 0 ? <Body muted>No rides logged in {monthLabel(sel)}.</Body> : types.map(([ty, mi]) => (
                <View key={ty} style={{ gap: 4 }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.body}>{ty}</Text><Mono size={13}>{fmtNum(mi, 1)} MI</Mono></View>
                  <View style={{ height: 5, backgroundColor: C.secondary }}><View style={{ height: 5, width: Math.max(4, miles ? (mi / miles) * 100 : 0) + '%', backgroundColor: t.primary }} /></View>
                </View>
              ))}
            </Panel>
          </>
        )}
      </ScrollView>
    </View>
  );
}
