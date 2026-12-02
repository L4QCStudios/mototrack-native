import { useAuth } from '@clerk/expo';
import { createRideSharePreview, type RideSharePreview as Preview } from '@workspace/api-client-react';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { RideCardFrame, RideRoute, RideStats, RideTitle } from '@workspace/mototrack-ui/components/native/ride-card';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { Sheet } from '@/components/Sheet';
import { Avatar } from '@/components/ui';
import { MediaImage } from '@/components/media';
import { RideMap } from '@/components/ride-map';
import { EventChip, GroupChip } from '@/components/social';
import { errMsg } from '@/lib/data';
import { fmtNum, shortDate } from '@/lib/geo';
import { formatRideTime, formatSpeed } from '@/lib/ride-metrics';
import { VISIBILITY, type Visibility } from '@/lib/types';

function SharedCard({ card }: { card: NonNullable<Preview['ride']> }) {
  return <RideCardFrame testID="shared-preview-card">
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      <Avatar name={card.rider_name} url={card.rider_avatar ?? undefined} />
      <Text style={[s.label, { flex: 1 }]}>{card.rider_name}</Text>
      {(card.distance_mi ?? 0) < 0.5 ? <Chip small variant="warning" label="Didn't count: under 0.5 mi" /> : null}
      {card.event_ride ? <EventChip /> : card.group_ride ? <GroupChip /> : null}
      {card.ride_type ? <Chip small label={card.ride_type} /> : null}
    </View>
    <RideTitle title={card.title} date={card.ride_date ? shortDate(card.ride_date) : undefined} />
    {card.photo_url ? <MediaImage uri={card.photo_url} style={{ height: M.mapHeight * 0.7, borderRadius: radii.control, backgroundColor: C.border }} contentFit="cover" /> : null}
    {card.simplified_route.length > 1
      ? <RideMap points={card.simplified_route} lite height={M.rideRoute} />
      : <RideRoute points={card.trace} />}
    <Text style={s.hint}>{card.road_name || card.ride_type || 'Ride'}</Text>
    <RideStats stats={[
      { label: 'Distance', value: card.distance_mi == null ? 'N/A' : fmtNum(card.distance_mi, 1), unit: 'mi' },
      { label: 'Time (approx.)', value: formatRideTime(card.duration_min, true) },
      { label: 'Top speed', value: formatSpeed(card.max_speed_mph), unit: 'mph' },
    ]} />
  </RideCardFrame>;
}

/** Receives only an ID, never the owner's full route or cached rider/media fallback. */
export function RideSharePreview({ rideId, ownerId, initialAudience }: {
  rideId: string; ownerId: string; initialAudience: Visibility;
}) {
  const { userId } = useAuth();
  const identity = useRef(userId); identity.current = userId;
  const generation = useRef(0), controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [open, setOpen] = useState(false), [scope, setScope] = useState('');
  const [audience, setAudience] = useState<Visibility>(initialAudience);
  const [preview, setPreview] = useState<Preview | null>(null), [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    mounted.current = true;
    setOpen(false); setPreview(null); setError(null); setBusy(false);
    return () => { mounted.current = false; ++generation.current; controller.current?.abort(); };
  }, [userId, rideId, ownerId]);
  const currentScope = ownerId + ':' + rideId;
  const visible = open && scope === currentScope && userId === ownerId;
  const close = () => {
    ++generation.current; controller.current?.abort(); controller.current = null;
    setOpen(false); setPreview(null); setError(null); setBusy(false);
  };
  const load = async (choice: Visibility) => {
    if (identity.current !== ownerId) return;
    const ticket = ++generation.current;
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setAudience(choice); setPreview(null); setError(null); setBusy(true);
    const current = () => mounted.current && !request.signal.aborted && ticket === generation.current && identity.current === ownerId;
    try {
      const data = await createRideSharePreview(rideId, { audience: choice }, {
        signal: request.signal, headers: { 'X-Share-Preview-Account': ownerId },
      });
      if (current()) setPreview(data);
    } catch (e) {
      if (current()) setError(errMsg(e, 'Could not load the shared preview. Your saved audience has not changed.'));
    } finally { if (current()) setBusy(false); }
  };
  const start = () => { setScope(currentScope); setOpen(true); void load(initialAudience); };
  if (!userId || userId !== ownerId) return null;
  return <>
    <Button variant="outline" icon="eye" label="Preview shared view" onPress={start} testID="open-share-preview" />
    <Sheet open={visible} onClose={close} title="Shared ride preview" eyebrow="Your privacy">
      {visible ? <>
        <Body>Preview only. Your saved audience does not change, and nothing is published or approved.</Body>
        <Caps>Preview audience</Caps>
        <View style={[s.row, { flexWrap: 'wrap', gap: space['2'] }]}>
          {VISIBILITY.map(option => <Chip key={option.key} label={option.label} active={audience === option.key}
            onPress={() => void load(option.key)} testID={'preview-audience-' + option.key} />)}
        </View>
        {busy ? <Skeleton h={M.mapHeight} /> : null}
        {error ? <Message tone="error" text={error} /> : null}
        {error ? <Button variant="outline" label="Retry preview" onPress={() => void load(audience)} testID="retry-share-preview" /> : null}
        {preview ? <Body>Saved audience: {VISIBILITY.find(option => option.key === preview.saved_audience)?.label}</Body> : null}
        {preview?.status === 'private' ? <Message tone="warn" text="Private means only you can view this ride. There is no shared card." /> : null}
        {preview?.status === 'age_restricted' ? <Panel>
          <Body>Unrelated riders cannot discover your Public rides until you confirm adult eligibility. You can preview Crew instead.</Body>
          <Button variant="outline" label="Review privacy settings" onPress={() => { close(); router.push('/privacy'); }} />
        </Panel> : null}
        {preview?.status === 'account_restricted' ? <Message tone="warn" text="Shared content is unavailable while account restrictions apply." /> : null}
        {preview?.status === 'content_review' ? <Message tone="warn" text="Sharing is paused while this ride needs safety review. Previewing does not publish it." /> : null}
        {preview?.status === 'available' && preview.ride ? <>
          <Body>This is an eligible, unblocked rider's view. Crew assumes an accepted friend with no other special relationships. Individual permissions can hide more.</Body>
          <SharedCard card={preview.ride} />
          <Body>The map uses the same privacy-trimmed geometry as shared rides. Map data excludes raw GPS samples, precise ride times and privacy-zone centres.</Body>
          <Text style={s.hint}>Privacy zones only protect the route map. Photos can still reveal a location, including embedded metadata. Review photos before sharing.</Text>
          {preview.hidden_photo_count > 0 ? <Message tone="warn" text="Some photos are hidden because they are not accessible to this audience. Restricted photos are never loaded in this preview." /> : null}
          <Text style={s.hint}>External photo access depends on its host. Cheers and comments are not interactive in this preview.</Text>
          <Button variant="outline" icon="refresh-cw" label="Refresh preview" onPress={() => void load(audience)} testID="refresh-share-preview" />
        </> : null}
      </> : null}
    </Sheet>
  </>;
}
