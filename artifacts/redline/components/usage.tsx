import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Modal, Text, View } from 'react-native';
import { Body, Button, Caps, Display, Mono, Panel, s } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { monthLabel, useUsage } from '@/lib/usage';

const C = colors.dark;

/** One placeholder banner per screen. Hidden for guests, Pro, unknown usage and live rides. */
export function AdBanner() {
  const u = useUsage();
  const t = useColors();
  if (!u.showAds) return null;
  return (
    <Panel testID="ad-banner" onPress={() => router.push('/upgrade')} style={{ borderStyle: 'dashed', borderColor: t.primary + '55', alignItems: 'center', gap: 4, paddingVertical: 14 }}>
      <Caps color={C.mutedForeground} style={{ fontSize: 10 }}>Placeholder</Caps>
      <Text style={[s.body, { textAlign: 'center' }]}>Ad - Free users see ads. Go Pro to remove.</Text>
    </Panel>
  );
}

export function UsageMeter() {
  const u = useUsage();
  const t = useColors();
  if (!u.usage) return null;
  const pro = u.isPro;
  return (
    <Panel testID="usage-meter" style={{ gap: 6 }} onPress={pro ? undefined : () => router.push('/upgrade')}>
      <Caps color={t.primary}>{monthLabel(u.usage.month)}</Caps>
      <Mono size={16}>{pro ? 'Rides Used: Unlimited' : 'Rides Used: ' + u.usage.used + ' / ' + u.usage.allowed + ' this month'}</Mono>
    </Panel>
  );
}

export function NoticeBar() {
  const u = useUsage();
  const t = useColors();
  if (!u.notice) return null;
  return (
    <Panel testID="notice" style={[s.row, { gap: 10 }]} onPress={() => u.setNotice(null)}>
      <Feather name="check-circle" size={16} color={t.primary} />
      <Body style={{ flex: 1 }}>{u.notice}</Body>
      <Feather name="x" size={14} color={C.mutedForeground} />
    </Panel>
  );
}

export function InterstitialHost() {
  const u = useUsage();
  return (
    <Modal visible={u.interstitialOpen} transparent animationType="fade" onRequestClose={u.closeInterstitial}>
      <View style={{ flex: 1, backgroundColor: C.scrim, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Panel glow style={{ gap: 14, width: '100%', maxWidth: 380, alignItems: 'center', paddingVertical: 28 }} testID="interstitial">
          <Caps color={C.mutedForeground}>Placeholder ad</Caps>
          <Display size={24} style={{ textAlign: 'center' }}>Interstitial Ad Would Show Here</Display>
          <Body muted style={{ textAlign: 'center' }}>No real ad network is connected. Your ride is already saved.</Body>
          <Button label="Close placeholder" icon="x" variant="outline" onPress={u.closeInterstitial} testID="interstitial-close" />
        </Panel>
      </View>
    </Modal>
  );
}
