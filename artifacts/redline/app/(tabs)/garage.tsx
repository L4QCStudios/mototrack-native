import { Feather } from '@expo/vector-icons';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { TopActions } from '@/components/chrome';
import { BikeForm } from '@/components/forms';
import {
  Body, Button, Caps, Chip, Display, EmptyState, ErrorState, LoadingBlock, Mono, PageHeader, Panel, ScreenTop, SignInCTA, s, success, tap, warn,
} from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useRedline, useWrite } from '@/lib/data';
import { fmtNum } from '@/lib/geo';
import type { Motorcycle } from '@/lib/types';

const C = colors.dark;
const OIL = 3000, TIRE = 6000;

function ServiceAlerts({ bikes, miles }: { bikes: Motorcycle[]; miles: Map<string, number> }) {
  const t = useColors();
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
    const col = isDue ? C.warning : t.primary;
    return (
      <View style={{ gap: 6 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Caps>{label}</Caps>
          <Mono size={13} style={{ color: isDue ? C.warning : C.foreground }}>{fmtNum(since, 0)} / {fmtNum(interval)} MI</Mono>
        </View>
        <View style={{ height: 6, backgroundColor: C.secondary }}><View style={{ height: 6, width: Math.min(100, (since / interval) * 100) + '%', backgroundColor: col }} /></View>
        {since > 0 ? <Button size="sm" variant={isDue ? 'soft' : 'ghost'} label={'Mark ' + label.toLowerCase() + ' done'} icon="check" loading={busy === k} onPress={onDone} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>
    );
  };
  return (
    <Panel style={{ gap: 14 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.foreground }}>Service watch</Caps>
        <View style={{ borderWidth: 1, borderColor: due ? C.warning : t.primary, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={[s.caps, { color: due ? C.warning : t.primary }]}>{due ? due + ' due' : 'All good'}</Text>
        </View>
      </View>
      {rows.map(({ b, tracked, oil, tire }) => (
        <View key={b.id} style={{ gap: 10, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12 }}>
          <Text style={[s.body, { fontFamily: 'Inter_600SemiBold' }]}>{b.nickname}</Text>
          <Bar k={b.id + 'oil_change_mi'} label="Oil" since={oil} interval={OIL} onDone={() => mark(b, 'oil_change_mi', tracked)} />
          <Bar k={b.id + 'tire_change_mi'} label="Tyres" since={tire} interval={TIRE} onDone={() => mark(b, 'tire_change_mi', tracked)} />
        </View>
      ))}
    </Panel>
  );
}

export default function Garage() {
  const t = useColors();
  const st = useRedline();
  const { update, remove } = useWrite();
  const [form, setForm] = useState<{ open: boolean; bike: Motorcycle | null }>({ open: false, bike: null });
  const miles = st.myRides.slice(0, 300).reduce((m, r) => (r.motorcycle_id ? m.set(r.motorcycle_id, (m.get(r.motorcycle_id) ?? 0) + (r.distance_mi ?? 0)) : m), new Map<string, number>());
  const setPrimary = async (b: Motorcycle) => { try { await update('Motorcycle', b.id, { is_primary: true }); success(); } catch { warn(); } };
  return (
    <View style={s.screen}>
      <ScreenTop brand right={<TopActions />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.content} refreshControl={<RefreshControl tintColor={t.primary} refreshing={st.isRefetching} onRefresh={() => st.refetch()} />}>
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
                {b.photo_url ? <MediaImage uri={b.photo_url} style={{ height: 170, margin: 1 }} contentFit="cover" /> : (
                  <View style={{ height: 110, margin: 1, backgroundColor: C.background, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="tool" size={30} color={t.primary + '88'} />
                  </View>
                )}
                <View style={{ padding: 14, gap: 6 }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Display size={24} style={{ flex: 1 }}>{b.nickname}</Display>
                    {b.bike_type ? <Chip small label={b.bike_type} /> : null}
                  </View>
                  <Text style={s.hint}>{[b.year, b.make, b.model].filter(Boolean).join(' ').toUpperCase()}{b.engine_cc ? ' · ' + b.engine_cc + 'cc' : ''}</Text>
                  <Mono size={18} accent>{fmtNum(miles.get(b.id) ?? 0, 1)} mi logged</Mono>
                  {b.notes ? <Body muted style={{ fontSize: 13 }}>{b.notes}</Body> : null}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                    <Pressable accessibilityLabel="Edit" onPress={() => { tap(); setForm({ open: true, bike: b }); }} style={s.iconBtn}><Feather name="edit-2" size={16} color={C.foreground} /></Pressable>
                    <Pressable accessibilityLabel="Set as primary" onPress={() => { tap(); setPrimary(b); }} style={[s.iconBtn, b.is_primary && { borderColor: C.warning }]}>
                      <Feather name="star" size={16} color={b.is_primary ? C.warning : C.foreground} />
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    <Pressable accessibilityLabel="Delete" onPress={async () => { tap(); try { await remove('Motorcycle', b.id); } catch { warn(); } }} style={[s.iconBtn, { borderColor: C.destructive + '66' }]}>
                      <Feather name="trash-2" size={16} color={C.destructive} />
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
