import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Modal, Text, View } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { monthLabel, useUsage } from '@/lib/usage';


/** One placeholder banner per screen. Hidden for guests, Pro, unknown usage and live rides. */
export function AdBanner() {
  const u = useUsage();
  if (!u.showAds) return null;
  return (
    <Panel testID="ad-banner" onPress={() => router.push('/upgrade')} style={{ borderStyle: 'dashed', borderColor: C.orange, alignItems: 'center', gap: space['1'], paddingVertical: space['4'] }}>
      <Caps color={C.muted}>Placeholder</Caps>
      <Text style={[s.body, { textAlign: 'center' }]}>Ad - Free users see ads. Go Pro to remove.</Text>
    </Panel>
  );
}

export function UsageMeter() {
  const u = useUsage();
  if (!u.usage) return null;
  const pro = u.isPro;
  return (
    <Panel testID="usage-meter" style={{ gap: space['2'] }} onPress={pro ? undefined : () => router.push('/upgrade')}>
      <Caps>{monthLabel(u.usage.month)}</Caps>
      <Mono size={T.h3.size}>{pro ? 'Rides Used: Unlimited' : 'Rides Used: ' + u.usage.used + ' / ' + u.usage.allowed + ' this month'}</Mono>
    </Panel>
  );
}

export function NoticeBar() {
  const u = useUsage();
  if (!u.notice) return null;
  return (
    <Panel testID="notice" style={[s.row, { gap: space['3'] }]} onPress={() => u.setNotice(null)}>
      <Feather name="check-circle" size={M.icon} color={C.orange} />
      <Body style={{ flex: 1 }}>{u.notice}</Body>
      <Feather name="x" size={M.icon} color={C.muted} />
    </Panel>
  );
}

export function InterstitialHost() {
  const u = useUsage();
  return (
    <Modal visible={u.interstitialOpen} transparent animationType="fade" onRequestClose={u.closeInterstitial}>
      <View style={{ flex: 1, backgroundColor: C.scrim, alignItems: 'center', justifyContent: 'center', padding: space['6'] }}>
        <Panel glow style={{ gap: space['4'], width: '100%', maxWidth: 380, alignItems: 'center', paddingVertical: space['8'] }} testID="interstitial">
          <Caps color={C.muted}>Placeholder ad</Caps>
          <Heading level={3} style={{ textAlign: 'center' }}>Interstitial Ad Would Show Here</Heading>
          <Body muted style={{ textAlign: 'center' }}>No real ad network is connected. Your ride is already saved.</Body>
          <Button label="Close placeholder" icon="x" variant="outline" onPress={u.closeInterstitial} testID="interstitial-close" />
        </Panel>
      </View>
    </Modal>
  );
}
