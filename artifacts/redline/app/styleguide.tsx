import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Alert, Message } from '@workspace/mototrack-ui/components/native/alert';
import { Avatar } from '@workspace/mototrack-ui/components/native/avatar';
import { Button, IconButton } from '@workspace/mototrack-ui/components/native/button';
import { Card, Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip, ChipSelect } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader, SectionTitle, Stars } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock, PulseDot, Skeleton, Spinner } from '@workspace/mototrack-ui/components/native/loading';
import { Logo } from '@workspace/mototrack-ui/components/native/logo';
import { RideCard } from '@workspace/mototrack-ui/components/native/ride-card';
import { RoutePreview, type TracePoint } from '@workspace/mototrack-ui/components/native/route-preview';
import { TelemetryChart, TelemetryDial, type TelemetryPoint } from '@workspace/mototrack-ui/components/native/telemetry-chart';
import { C, FONTS, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caption, Caps, Display, Heading, Label, Mono, StatBlock } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop, content } from '@/components/ui';
import { RideMap } from '@/components/ride-map';
import { PermissionPrimer } from '@/components/recording-extras';
import { EncounterCard, EventChip, GroupChip } from '@/components/social';
import type { RoutePoint } from '@/lib/types';

/* Sample geometry for the reference only (normalised 0..1 route coordinates). */
const ROUTE: TracePoint[] = [
  { x: 0.05, y: 0.8 }, { x: 0.2, y: 0.62 }, { x: 0.32, y: 0.7 }, { x: 0.45, y: 0.4 },
  { x: 0.6, y: 0.48 }, { x: 0.72, y: 0.22 }, { x: 0.86, y: 0.3 }, { x: 0.95, y: 0.12 },
];
/* Sample lat/lng for the map reference only. */
const GEO: RoutePoint[] = [
  { lat: 39.755, lng: -105.221 }, { lat: 39.758, lng: -105.236 }, { lat: 39.766, lng: -105.247 },
  { lat: 39.774, lng: -105.262, breakBefore: true }, { lat: 39.781, lng: -105.274 }, { lat: 39.79, lng: -105.29 },
];
const SAMPLE_ENCOUNTER = { id: 'sample', at: '2025-06-14T15:20:00Z', coarse_place: 'near Peak to Peak Hwy, Nederland', following: false,
  rider: { user_id: 'sample', name: 'Sam Rider', handle: 'samrides', avatar: null, bike: 'Naked · Street Triple' } };
const SPEED: TelemetryPoint[] = [0, 4, 9, 14, 18, 24, 30].map((x, i) => ({ x, y: [0, 28, 41, 52, 47, 58, 36][i] }));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: space['3'] }}><SectionTitle title={title} />{children}</View>;
}
function Swatch({ name, value }: { name: string; value: string }) {
  return (
    <View style={{ width: '47%', gap: space['2'] }}>
      <View style={{ height: M.touch, borderRadius: radii.control, backgroundColor: value, borderWidth: M.border, borderColor: C.border }} />
      <Label>{name}</Label>
      <Text style={[s.hint, s.mono]}>{value}</Text>
    </View>
  );
}

export default function Styleguide() {
  const [pressed, setPressed] = useState(false);
  const [chip, setChip] = useState<'Commute' | 'Canyon' | 'Touring'>('Canyon');
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Profile" />
      <ScrollView contentContainerStyle={content}>
        <PageHeader eyebrow="Reference" title="MotoTrack design system" description="Every native token and component the app is built from." />

        <Section title="Colours">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['3'] }}>
            {(Object.keys(C) as (keyof typeof C)[]).map((k) => <Swatch key={k} name={k} value={C[k]} />)}
          </View>
        </Section>

        <Section title="Typography">
          <Panel style={{ gap: space['3'] }}>
            <Display>Display</Display>
            <Heading level={1}>Heading 1</Heading>
            <Heading level={2}>Heading 2</Heading>
            <Heading level={3}>Heading 3</Heading>
            <Body>Body copy in Inter for reading on the road.</Body>
            <Label>Label</Label>
            <Caps>Caps eyebrow</Caps>
            <Caption>Caption text</Caption>
            <Mono size={M.rideStat} accent>128.4</Mono>
            {(Object.keys(FONTS) as (keyof typeof FONTS)[]).map((k) => <Text key={k} style={[s.hint, { fontFamily: FONTS[k] }]}>{k}: {FONTS[k]}</Text>)}
          </Panel>
        </Section>

        <Section title="Logo">
          <Panel style={{ gap: space['4'] }}>
            <Logo />
            <Logo tone="muted" />
            <View style={[s.row, { gap: space['4'] }]}><Logo wordmark={false} /><Logo wordmark={false} tone="muted" /><Logo wordmark={false} size={M.emptyMark} /></View>
          </Panel>
        </Section>

        <Section title="Buttons">
          <Panel style={{ gap: space['3'] }}>
            <Button label={pressed ? 'Native control works' : 'Primary'} icon="play" onPress={() => setPressed(true)} testID="styleguide-primary" />
            <Button label="Secondary" variant="outline" />
            <Button label="Neutral" variant="neutral" />
            <Button label="Ghost" variant="ghost" />
            <Button label="Danger" variant="danger" icon="trash-2" />
            <Button label="Loading" loading />
            <Button label="Disabled" disabled />
            <View style={[s.row, { gap: space['3'] }]}><IconButton icon="settings" label="Settings" onPress={() => setPressed(true)} /><IconButton icon="share-2" label="Share" disabled onPress={() => setPressed(true)} /></View>
          </Panel>
        </Section>

        <Section title="Inputs">
          <Panel style={{ gap: space['3'] }}>
            <Field label="Ride title" placeholder="Sunday canyon cruise" />
            <Field label="With hint" hint="Shown to your crew" defaultValue="Front Range" />
            <Field label="With error" error="Title is required" />
            <Field label="Disabled" editable={false} defaultValue="Locked" />
          </Panel>
        </Section>

        <Section title="Chips">
          <Panel style={{ gap: space['3'] }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
              <Chip label="Neutral" /><Chip label="Live GPS" variant="live" /><Chip label="Warning" variant="warning" /><Chip label="EVENT" variant="event" />
              <Chip label="Active" active /><Chip label="Disabled" disabled /><Chip small label="Small" />
            </View>
            <ChipSelect label="Ride type" options={['Commute', 'Canyon', 'Touring'] as const} value={chip} onChange={setChip} />
          </Panel>
        </Section>

        <Section title="Cards">
          <Card><Body>Card surface, radius 20.</Body></Card>
          <Panel glow onPress={() => setPressed(true)}><Body>Pressable panel with focus ring.</Body></Panel>
          <View style={[s.row, { gap: space['3'] }]}>
            <Avatar name="Sam Rider" /><Avatar name="Alex Moto" size={M.touch} />
            <Stars value={4} />
          </View>
        </Section>

        <Section title="Ride">
          <RideCard title="Peak to Peak loop" date="Jun 14" route={ROUTE} stats={[
            { label: 'Distance', value: '84.2', unit: 'mi' }, { label: 'Time', value: '2:14' }, { label: 'Top speed', value: 61, unit: 'mph' },
          ]} />
          <View style={{ flexDirection: 'row', gap: space['3'] }}>
            <Panel style={{ flex: 1 }}><StatBlock label="Distance" value="84.2" unit="mi" accent /></Panel>
            <Panel style={{ flex: 1 }}><StatBlock label="Avg" value={38} unit="mph" /></Panel>
          </View>
        </Section>

        <Section title="Route">
          <Panel style={{ gap: space['3'] }}>
            <RoutePreview points={ROUTE} />
            <RoutePreview points={ROUTE.slice(0, 5)} live height={M.rideRoute} />
            <RoutePreview points={[]} height={M.rideRoute} emptyLabel="No GPS points yet" />
          </Panel>
        </Section>

        <Section title="Maps">
          <Panel style={{ gap: space['3'] }}>
            <Caption>Finished route: teal 4px round line, green start, chalk finish. Gaps are never joined.</Caption>
            <RideMap points={GEO} />
            <Caption>Live: chalk dot with teal pulse (static under reduced motion or in background).</Caption>
            <RideMap points={GEO.slice(0, 3)} live height={M.rideRoute} />
            <Caption>Feed lite map</Caption>
            <RideMap points={GEO} lite height={M.rideRoute} />
            <RideMap points={[]} height={M.rideRoute} />
          </Panel>
        </Section>

        <Section title="Social">
          <Panel style={{ gap: space['3'] }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}><EventChip /><GroupChip /></View>
          </Panel>
          <EncounterCard e={SAMPLE_ENCOUNTER} onFollow={() => setPressed(true)} />
          <EncounterCard e={{ ...SAMPLE_ENCOUNTER, id: 'sample-2', following: true }} onFollow={() => setPressed(true)} />
        </Section>

        <Section title="Permission states">
          <PermissionPrimer onContinue={() => setPressed(true)} onCancel={() => setPressed(false)} />
          <Alert variant="warning" title="Location is off" actionLabel="Open settings" onAction={() => setPressed(true)}>MotoTrack needs location to draw your route.</Alert>
          <Alert variant="info" title="Only while using the app">Recording pauses when the phone locks. Allow Always to keep tracking.</Alert>
          <Alert variant="success" title="Ready to ride">Location access is set.</Alert>
        </Section>

        <Section title="Telemetry">
          <Panel style={{ gap: space['4'], alignItems: 'center' }}>
            <TelemetryDial speed={42} live />
            <View style={{ alignSelf: 'stretch' }}><TelemetryChart data={SPEED} title="Speed" xUnit="min" yUnit="mph" variant="area" /></View>
          </Panel>
        </Section>

        <Section title="Feedback">
          <Alert variant="info" title="GPS is locked">Recording uses your live position.</Alert>
          <Alert variant="success" title="Ride saved" />
          <Alert variant="warning" title="Weak signal" actionLabel="Retry" onAction={() => setPressed(false)} />
          <Alert variant="danger" title="Could not save" />
          <Message tone="ok" text="Profile saved" />
          <View style={[s.row, { gap: space['3'] }]}><Spinner /><PulseDot /></View>
          <Skeleton h={M.touch} />
          <LoadingBlock label="Loading rides…" />
          <EmptyState title="No rides yet" description="Start a ride and it lands here." actionLabel="Start ride" onAction={() => setPressed(true)} />
        </Section>
      </ScrollView>
    </View>
  );
}
