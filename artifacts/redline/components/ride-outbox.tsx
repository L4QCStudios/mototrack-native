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
  if (!outbox.rows.length && !outbox.error) return null;
  const rows = [...outbox.rows].reverse().slice(0, 10);
  return <Panel style={{ gap: space['3'] }}>
    <Caps>Saved on this device</Caps>
    <Message text={outbox.error} />
    {!outbox.online ? <Text style={s.hint}>Offline. Queued rides sync when you reopen the app with a connection.</Text> : null}
    {rows.map(row => <View key={row.key} style={{ gap: space['2'] }} testID={'queued-' + row.key}>
      <Text style={s.label}>{row.title}</Text>
      <Chip small label={row.state === 'synced' ? row.discarded ? 'Too short · not counted' : 'Synced' : row.state === 'failed' ? 'Needs attention' : row.state === 'expired' ? 'GPS expired' : row.state === 'uploading' ? 'Syncing' : 'Pending sync'} />
      <Message text={row.error} />
      {row.remoteId ? <Button variant="outline" label="View saved ride" icon="arrow-up-right" onPress={() => router.push({ pathname: '/passed/[rideId]', params: { rideId: row.remoteId! } })} /> : null}
      {row.state === 'failed' || row.state === 'pending' ? <Button variant="outline" label="Retry sync" icon="refresh-cw" disabled={!outbox.online} onPress={() => { void outbox.retry(row.key); }} /> : null}
      {row.state === 'failed' ? <Button variant="soft" label="Check ride allowance" onPress={() => router.push('/upgrade')} /> : null}
    </View>)}
  </Panel>;
}
