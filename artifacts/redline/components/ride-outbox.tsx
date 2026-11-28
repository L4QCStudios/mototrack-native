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
    <Caps>Ride sync status</Caps>
    <Message text={outbox.error} />
    {!outbox.online ? <Text style={s.hint}>Offline. Your unsynced rides are backed up here and will sync to your account when the app is open and connected.</Text> : null}
    {rows.map(row => <View key={row.key} style={{ gap: space['2'] }} testID={'queued-' + row.key}>
      <Text style={s.label}>{row.title}</Text>
      <Chip small label={row.state === 'synced' ? row.discarded ? 'Too short · not counted' : 'Saved to your account' : row.state === 'failed' ? 'Sync needs attention' : row.state === 'expired' ? 'GPS expired' : row.state === 'uploading' ? 'Syncing to your account' : 'Waiting to sync to your account'} />
      <Message text={row.error} />
      {row.remoteId ? <Button variant="outline" label="View saved ride" icon="arrow-up-right" onPress={() => router.push({ pathname: '/passed/[rideId]', params: { rideId: row.remoteId! } })} /> : null}
      {row.state === 'failed' || row.state === 'pending' ? <Button variant="outline" label="Retry sync" icon="refresh-cw" disabled={!outbox.online} onPress={() => { void outbox.retry(row.key); }} /> : null}
      {row.state === 'failed' ? <Button variant="soft" label="Check ride allowance" onPress={() => router.push('/upgrade')} /> : null}
    </View>)}
  </Panel>;
}
