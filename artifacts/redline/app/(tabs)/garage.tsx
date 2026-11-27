import { Feather } from '@expo/vector-icons';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { BikeForm } from '@/components/forms';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, radii, s, space, T } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ErrorState, ScreenTop, SignInCTA, content } from '@/components/ui';
import { useRedline, useWrite } from '@/lib/data';
import { fmtNum } from '@/lib/geo';
import type { Motorcycle } from '@/lib/types';

const OIL = 3000, TIRE = 6000;

function ServiceAlerts({ bikes, miles }: { bikes: Motorcycle[]; miles: Map<string, number> }) {
  const { update } = useWrite();
  const [busy, setBusy] = useState<string | null>(null);
  const rows = bikes.map((b) => {
    const tracked = miles.get(b.id) ?? 0;
    return { b, tracked, oil: Math.max(0, tracked - (b.oil_change_mi ?? 0)), tire: Math.max(0, tracked - (b.tire_change_mi ?? 0)) };
  });
  const due = rows.filter((r) => r.oil >= OIL || r.tire >= TIRE).length;
  const mark = async (b: Motorcycle, field: 'oil_change_mi' | 'tire_change_mi', tracked: number) => {
    setBusy(b.id + field);
    try { await update('Motorcycle', b.id, { [field]: tracked }); success(); } catch { warn(); } finally { setBusy(null); }
  };
  const Bar = ({ label, since, interval, onDone, k }: { label: string; since: number; interval: number; onDone: () => void; k: string }) => {
    const isDue = since >= interval;
    const col = isDue ? C.warning : C.orange;
    return (
      <View style={{ gap: space['2'] }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Caps>{label}</Caps>
          <Text><Mono size={T.h3.size} style={{ color: isDue ? C.warning : C.chalk }}>{fmtNum(since, 0)} / {fmtNum(interval)}</Mono><Text style={s.unit}> mi</Text></Text>
        </View>
        <View style={{ height: space['2'], backgroundColor: C.border }}><View style={{ height: space['2'], width: Math.min(100, (since / interval) * 100) + '%', backgroundColor: col }} /></View>
        {since > 0 ? <Button size="sm" variant={isDue ? 'soft' : 'ghost'} label={'Mark ' + label.toLowerCase() + ' done'} icon="check" loading={busy === k} onPress={onDone} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>
    );
  };
  return (
    <Panel style={{ gap: space['4'] }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.chalk }}>Service watch</Caps>
        <View style={{ borderWidth: M.border, borderColor: due ? C.warning : C.success, borderRadius: radii.pill, paddingHorizontal: space['3'], paddingVertical: space['1'] }}>
          <Text style={[s.caps, { color: due ? C.warning : C.success }]}>{due ? due + ' due' : 'All good'}</Text>
        </View>
      </View>
      {rows.map(({ b, tracked, oil, tire }) => (
        <View key={b.id} style={{ gap: space['3'], borderTopWidth: M.border, borderTopColor: C.border, paddingTop: space['3'] }}>
          <Text style={s.label}>{b.nickname}</Text>
          <Bar k={b.id + 'oil_change_mi'} label="Oil" since={oil} interval={OIL} onDone={() => mark(b, 'oil_change_mi', tracked)} />
          <Bar k={b.id + 'tire_change_mi'} label="Tyres" since={tire} interval={TIRE} onDone={() => mark(b, 'tire_change_mi', tracked)} />
        </View>
      ))}
    </Panel>
  );
}

export default function Garage() {
  const st = useRedline();
  const { update, remove } = useWrite();
  const [form, setForm] = useState<{ open: boolean; bike: Motorcycle | null }>({ open: false, bike: null });
  const miles = st.myRides.slice(0, 300).reduce((m, r) => (r.motorcycle_id ? m.set(r.motorcycle_id, (m.get(r.motorcycle_id) ?? 0) + (r.distance_mi ?? 0)) : m), new Map<string, number>());
  const setPrimary = async (b: Motorcycle) => { try { await update('Motorcycle', b.id, { is_primary: true }); success(); } catch { warn(); } };
  return (
    <View style={s.screen}>
      <ScreenTop brand right={<TopActions />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={content} refreshControl={<RefreshControl tintColor={C.orange} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}>
        <PageHeader eyebrow="My garage" title="The machines" description="Your bikes show on your rider profile, so event hosts know what kind of rides to invite you on."
          actions={st.uid ? <Button label="Add motorcycle" icon="plus" size="sm" onPress={() => setForm({ open: true, bike: null })} testID="add-bike" /> : undefined} />
        {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : st.isLoading ? <LoadingBlock label="Opening the garage…" /> : !st.uid ? <SignInCTA text="Sign in to build your garage" /> : st.myBikes.length === 0 ? (
          <EmptyState icon="tool" title="Your garage is empty" description="Add your bike so other riders know what you ride — and what events to invite you to."
            action={<Button label="Add your first motorcycle" icon="plus" onPress={() => setForm({ open: true, bike: null })} />} />
        ) : (
          <>
            <ServiceAlerts bikes={st.myBikes} miles={miles} />
            {st.myBikes.map((b) => (
              <Panel key={b.id} padded={false} glow={b.is_primary}>
                {b.photo_url ? <MediaImage uri={b.photo_url} style={{ height: M.mapHeight, margin: space['1'] }} contentFit="cover" /> : (
                  <View style={{ height: M.mapHeight, margin: space['1'], backgroundColor: C.asphalt, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="tool" size={M.icon} color={C.orange} />
                  </View>
                )}
                <View style={{ padding: space['4'], gap: space['2'] }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Heading level={3} style={{ flex: 1 }}>{b.nickname}</Heading>
                    {b.bike_type ? <Chip small label={b.bike_type} /> : null}
                  </View>
                  <Text style={s.hint}>{[b.year, b.make, b.model].filter(Boolean).join(' ').toUpperCase()}{b.engine_cc ? ' · ' + b.engine_cc : ''}</Text>
                  <Text><Mono size={T.h3.size} accent>{fmtNum(miles.get(b.id) ?? 0, 1)}</Mono><Text style={s.unit}> mi logged</Text></Text>
                  {b.notes ? <Body muted>{b.notes}</Body> : null}
                  <View style={{ flexDirection: 'row', gap: space['2'], marginTop: space['2'] }}>
                    <Pressable accessibilityLabel="Edit" onPress={() => { tap(); setForm({ open: true, bike: b }); }} style={s.iconBtn}><Feather name="edit-2" size={M.icon} color={C.chalk} /></Pressable>
                    <Pressable accessibilityLabel="Set as primary" onPress={() => { tap(); setPrimary(b); }} style={[s.iconBtn, b.is_primary && { borderColor: C.warning }]}>
                      <Feather name="star" size={M.icon} color={b.is_primary ? C.warning : C.chalk} />
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    <Pressable accessibilityLabel="Delete" onPress={async () => { tap(); try { await remove('Motorcycle', b.id); } catch { warn(); } }} style={[s.iconBtn, { borderColor: C.danger }]}>
                      <Feather name="trash-2" size={M.icon} color={C.danger} />
                    </Pressable>
                  </View>
                </View>
              </Panel>
            ))}
          </>
        )}
      </ScrollView>
      <BikeForm open={form.open} bike={form.bike} onClose={() => setForm({ open: false, bike: null })} />
    </View>
  );
}
