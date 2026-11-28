import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Caps } from '@workspace/mototrack-ui/components/native/typography';
import { s, space } from '@workspace/mototrack-ui/components/native/theme';
import { useRideOutbox } from '@/lib/recording/outbox-provider';
export function RideOutboxStatus() {
  const outbox = useRideOutbox();
  // Never hide an older device-only ride behind newer synced summaries.
  const waiting = outbox.rows.filter(row => row.state !== 'synced' && row.state !== 'expired');
  const history = outbox.rows.filter(row => row.state === 'synced' || row.state === 'expired');
  const rows = [...waiting.reverse(), ...history.reverse().slice(0, 1)];
  return <Panel style={{ gap: space['3'] }} testID="ride-save-status">
    <Caps>Ride save status</Caps>
    <Message text={outbox.error} />
    {!outbox.ready ? <Text style={s.hint}>Checking rides saved on this device…</Text> : null}
    {outbox.ready && !outbox.error && !rows.length ? <Text style={s.hint}>No saved rides are listed on this device. Check Feed → My rides for rides already saved to your account.</Text> : null}
    {waiting.length ? <Text style={s.hint}>Account sync is not confirmed yet. Keep the app and its storage until syncing finishes.</Text> : null}
    {!outbox.online && waiting.length ? <Text style={s.hint}>You are offline. Your device-only rides remain here; reconnect to retry syncing.</Text> : null}
    {rows.map(row => <View key={row.key} style={{ gap: space['2'] }} testID={'queued-' + row.key}>
      <Text style={s.label}>{row.title}</Text>
      <Text style={s.hint}>{new Date(row.createdAt).toLocaleString()}</Text>
      <View accessibilityLiveRegion="polite"><Chip small label={row.state === 'synced' ? row.discarded ? 'Not saved — too short' : 'Saved to your account' : row.state === 'expired' ? 'Device GPS copy expired' : 'Saved on this device'} /></View>
      {row.state !== 'synced' && row.state !== 'expired' ? <Text style={s.hint}>{row.state === 'failed' ? 'Sync needs attention.' : row.state === 'uploading' ? 'Syncing to your account…' : 'Waiting to sync to your account.'}</Text> : null}
      <Message text={row.error} />
      {row.state === 'synced' && !row.discarded && row.remoteId ? <Button variant="outline" label="View saved ride" icon="arrow-up-right" onPress={() => router.push({ pathname: '/rides/[rideId]', params: { rideId: row.remoteId! } })} /> : null}
      {row.state === 'failed' || row.state === 'pending' ? <Button variant="outline" label="Retry sync" icon="refresh-cw" disabled={!outbox.online} onPress={() => { void outbox.retry(row.key); }} /> : null}
      {row.state === 'failed' ? <Button variant="soft" label="Check ride allowance" onPress={() => router.push('/upgrade')} /> : null}
    </View>)}
  </Panel>;
}
