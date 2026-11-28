import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { usableGarageBikes } from '@/lib/garage-access';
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
import { GarageReminderSettings } from '@/components/GarageReminderSettings';
import { getGetGarageQueryKey, markGarageService, useGetGarage } from '@workspace/api-client-react';
import type { GarageBikeMileage, GarageServiceMileage } from '@workspace/api-client-react';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { fmtNum } from '@/lib/geo';
import type { Motorcycle } from '@/lib/types';
import { useUsage } from '@/lib/usage';

type ServiceKey = 'oil' | 'tire';

function LockedBike({ bike, onDelete }: { bike: Motorcycle; onDelete: () => Promise<unknown> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await onDelete(); success(); }
    catch { warn(); setError('Could not confirm deletion. Refresh Garage before trying again.'); }
    finally { setBusy(false); }
  };
  return <Panel style={{ gap: space['3'] }} testID={'locked-bike-' + bike.id}>
    <Heading level={3}>{bike.nickname}</Heading>
    <View style={{ minHeight: M.mapHeight, alignItems: 'center', justifyContent: 'center', gap: space['3'], backgroundColor: C.asphalt, padding: space['4'] }}>
      <Feather name="lock" size={M.icon} color={C.orange} />
      <Heading level={3}>Motorcycle locked</Heading>
      <Body muted style={{ textAlign: 'center' }}>Extra motorcycles need Pro. Your details, recorded mileage and service information are saved, but unavailable while locked.</Body>
      <Body muted style={{ textAlign: 'center' }}>Your primary bike stays available for free. Pro unlocks this bike and its saved information.</Body>
    </View>
    <Button label="View Pro options" variant="outline" disabled={busy} onPress={() => router.navigate('/upgrade')} testID={'bike-pro-' + bike.id} />
    <Message tone="error" text={error} />
    {confirm ? <View style={{ gap: space['2'] }}>
      <Body>Delete {bike.nickname} permanently? Its Garage information will be removed. Your saved rides will stay.</Body>
      <Button label={busy ? 'Deleting…' : 'Delete permanently'} variant="danger" disabled={busy} onPress={remove} testID={'confirm-delete-' + bike.id} />
      <Button label="Keep motorcycle" variant="ghost" disabled={busy} onPress={() => setConfirm(false)} />
    </View> : <Button label="Delete motorcycle" icon="trash-2" variant="ghost" onPress={() => setConfirm(true)} testID={'delete-locked-' + bike.id} />}
  </Panel>;
}

function ServiceAlerts({ bikes, garage, uid, onRefresh }: { bikes: Motorcycle[]; garage: GarageBikeMileage[]; uid: string; onRefresh: () => Promise<unknown> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const byId = new Map(garage.map((g) => [g.id, g] as const));
  const rows = bikes.map((b) => ({ b, g: byId.get(b.id) })).filter((r): r is { b: Motorcycle; g: GarageBikeMileage } => !!r.g);
  const due = rows.filter(({ g }) => g.oil.due || g.tire.due).length;
  const mark = async (g: GarageBikeMileage, service: ServiceKey) => {
    if (busy) return;
    const row = g[service];
    setBusy(g.id + service); setFailure(null);
    try {
      await markGarageService(g.id, { service, expected_cycle: row.cycle }, { headers: { 'X-Reminder-Account': uid } });
      success();
    } catch {
      warn();
      setFailure('Could not confirm that service was marked done. Mileage has been refreshed; check it before trying again.');
    } finally {
      try { await onRefresh(); } finally { setBusy(null); }
    }
  };
  const Bar = ({ label, row, onDone, k }: { label: string; row: GarageServiceMileage; onDone: () => void; k: string }) => {
    const col = row.due ? C.warning : C.orange;
    return (
      <View style={{ gap: space['2'] }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Caps>{label}</Caps>
          <Text><Mono size={T.h3.size} style={{ color: row.due ? C.warning : C.chalk }}>{fmtNum(row.since_mi, 0)} / {fmtNum(row.interval_mi)}</Mono><Text style={s.unit}> mi</Text></Text>
        </View>
        <View style={{ height: space['2'], backgroundColor: C.border }}><View style={{ height: space['2'], width: Math.min(100, row.interval_mi > 0 ? (row.since_mi / row.interval_mi) * 100 : 0) + '%', backgroundColor: col }} /></View>
        {row.since_mi > 0 ? <Button size="sm" variant={row.due ? 'soft' : 'ghost'} label={'Mark ' + label.toLowerCase() + ' done'} icon="check" loading={busy === k} disabled={!!busy} onPress={onDone} style={{ alignSelf: 'flex-start' }} testID={'mark-' + k} /> : null}
      </View>
    );
  };
  return (
    <Panel style={{ gap: space['4'] }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps style={{ color: C.chalk }}>Service watch</Caps>
        <View style={{ borderWidth: M.border, borderColor: due ? C.warning : C.border, borderRadius: radii.pill, paddingHorizontal: space['3'], paddingVertical: space['1'] }}>
          <Text style={[s.caps, { color: due ? C.warning : C.chalk }]}>{due ? due + ' at preset' : 'Below presets'}</Text>
        </View>
      </View>
      <Body muted>Counts only rides recorded on this account. Unrecorded rides and odometer miles are not included. The 3,000 mi oil and 6,000 mi tyre intervals are MotoTrack presets, not manufacturer recommendations, and say nothing about tyre condition.</Body>
      <Message text={failure} />
      {rows.map(({ b, g }) => (
        <View key={b.id} style={{ gap: space['3'], borderTopWidth: M.border, borderTopColor: C.border, paddingTop: space['3'] }}>
          <Text style={s.label}>{b.nickname}</Text>
          <Bar k={g.id + 'oil'} label="Oil" row={g.oil} onDone={() => mark(g, 'oil')} />
          <Bar k={g.id + 'tire'} label="Tyres" row={g.tire} onDone={() => mark(g, 'tire')} />
        </View>
      ))}
    </Panel>
  );
}

export default function Garage() {
  const st = useRedline();
  const { usage, isPro, usageLoading, refetchUsage } = useUsage();
  const checkingPlan = usageLoading || !usage;
  const { update, remove } = useWrite();
  const [form, setForm] = useState<{ open: boolean; bike: Motorcycle | null }>({ open: false, bike: null });
  const garageQ = useGetGarage({ query: { queryKey: [...getGetGarageQueryKey(), st.uid], enabled: !!st.uid } });
  const garage = st.uid && garageQ.data && garageQ.data.owner_id === st.uid && !garageQ.isError ? garageQ.data : null;
  const bikeCount = garage?.bikes.length ?? st.myBikes.length;
  const bikes: Motorcycle[] = garage ? garage.bikes.map(g => ({ ...g.motorcycle, locked: g.locked })) : st.myBikes;
  const usableBikes = usableGarageBikes(bikes, isPro && !checkingPlan);
  const usableIds = new Set(usableBikes.map(b => b.id));
  const serviceRows: GarageBikeMileage[] = (garage?.bikes ?? [])
    .flatMap(g => !g.locked && usableIds.has(g.id) && g.oil && g.tire && typeof g.tracked_mi === 'number'
      ? [{ id: g.id, tracked_mi: g.tracked_mi, oil: g.oil, tire: g.tire }] : []);
  const miles = new Map((garage?.bikes ?? []).map((g) => [g.id, g.tracked_mi] as const));
  const refreshAll = () => Promise.all([garageQ.refetch(), st.refetch()]);
  const garageBusy = !!st.uid && !garageQ.data && (garageQ.isLoading || garageQ.isFetching) && !garageQ.isError;
  const setPrimary = async (b: Motorcycle) => { try { await update('Motorcycle', b.id, { is_primary: true }); success(); refreshAll(); } catch { warn(); } };
  return (
    <View style={s.screen}>
      <ScreenTop brand right={<TopActions />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={content} refreshControl={<RefreshControl tintColor={C.orange} refreshing={st.isRefetching || garageQ.isRefetching} onRefresh={() => { refreshAll(); }} />}>
        <PageHeader eyebrow="My Garage" title="Your Stable" description="Your bikes show on your rider profile, so event hosts know what kind of rides to invite you on."
          actions={st.uid ? <Button label="Add motorcycle" icon="plus" size="sm" disabled={checkingPlan || st.isLoading || st.isError} onPress={() => setForm({ open: true, bike: null })} testID="add-bike" /> : undefined} />
        {st.uid && usage && !isPro ? <Body muted>One motorcycle is usable for free. Add your other bikes to see them in your Garage as locked cards. Pro unlocks their details and features. You can still delete locked bikes.</Body> : null}
        {st.uid && !usage && !usageLoading ? <View style={{ gap: space['2'] }}><Body muted>Could not check Garage access. Retry to confirm how your bike will be saved.</Body><Button label="Retry account check" variant="ghost" size="sm" onPress={() => { void refetchUsage(); }} /></View> : null}
        {st.uid ? <GarageReminderSettings /> : null}
        {st.isError ? <ErrorState onRetry={() => st.refetch()} error={st.error} /> : st.isLoading ? <LoadingBlock label="Opening the garage…" /> : !st.uid ? <SignInCTA text="Sign in to build your garage" /> : bikes.length === 0 ? (
          <EmptyState icon="tool" title="Your garage is empty" description="Add your bike so other riders know what you ride — and what events to invite you to."
            action={<Button label="Add your first motorcycle" icon="plus" disabled={checkingPlan} onPress={() => setForm({ open: true, bike: null })} />} />
        ) : (
          <>
            {garage ? <ServiceAlerts bikes={usableBikes} garage={serviceRows} uid={st.uid} onRefresh={refreshAll} />
              : garageBusy ? <LoadingBlock label="Loading recorded mileage…" />
              : <ErrorState onRetry={() => { garageQ.refetch(); }} error={garageQ.error ?? new Error('Mileage did not match this account.')} />}
            {bikes.map((b) => !usableIds.has(b.id) ? <LockedBike key={b.id} bike={b} onDelete={async () => { await remove('Motorcycle', b.id); await refreshAll(); }} /> : (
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
                  <Text><Mono size={T.h3.size} accent>{miles.has(b.id) ? fmtNum(miles.get(b.id) ?? 0, 1) : '--'}</Mono><Text style={s.unit}> mi recorded</Text></Text>
                  {b.notes ? <Body muted>{b.notes}</Body> : null}
                  <View style={{ flexDirection: 'row', gap: space['2'], marginTop: space['2'] }}>
                    <Pressable accessibilityLabel="Edit" onPress={() => { tap(); setForm({ open: true, bike: b }); }} style={s.iconBtn}><Feather name="edit-2" size={M.icon} color={C.chalk} /></Pressable>
                    <Pressable accessibilityLabel="Set as primary" onPress={() => { tap(); setPrimary(b); }} style={[s.iconBtn, b.is_primary && { borderColor: C.warning }]}>
                      <Feather name="star" size={M.icon} color={b.is_primary ? C.warning : C.chalk} />
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    <Pressable accessibilityLabel="Delete" onPress={async () => { tap(); try { await remove('Motorcycle', b.id); refreshAll(); } catch { warn(); } }} style={[s.iconBtn, { borderColor: C.danger }]}>
                      <Feather name="trash-2" size={M.icon} color={C.danger} />
                    </Pressable>
                  </View>
                </View>
              </Panel>
            ))}
          </>
        )}
      </ScrollView>
      <BikeForm open={form.open && (!form.bike || usableIds.has(form.bike.id))} bike={form.bike} willLock={!isPro && bikeCount >= 1} onClose={() => setForm({ open: false, bike: null })} />
    </View>
  );
}
