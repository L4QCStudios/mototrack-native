import React, { useEffect, useState } from 'react';
import { useAuth } from '@clerk/expo';
import { Modal, ScrollView, View } from 'react-native';
import { LegalLinks } from '@/components/LegalLinks';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Body, Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { C, space } from '@workspace/mototrack-ui/components/native/theme';
import { useSubscription } from '@/lib/revenuecat';
import { useUsage } from '@/lib/usage';
import { tr } from '@/lib/localization/runtime';

export function ProPurchaseActions({ active = false }: { active?: boolean }) {
  const billing = useSubscription();
  const usage = useUsage();
  const { userId } = useAuth();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setConfirm(false); }, [userId, usage.recPhase]);
  const live = usage.recPhase === 'live';
  const disabled = billing.busy || billing.loading || live;
  const label = billing.pendingVerification ? tr('Verify Pro access') :
    billing.annual ? tr('Go Pro — {price}/year', { price: billing.annual.product.priceString }) : tr('Go Pro');
  return <View style={{ gap: space['3'] }}>
    {billing.testMode ? <Caps>Test Store · No real charges</Caps> : null}
    {!active ? <>
      <Body muted>Unlimited rides, all bikes unlocked and no ads while Pro is active.</Body>
      <Button label={label} icon="zap" size="lg" loading={billing.busy || billing.loading}
        disabled={disabled || !billing.annual || !billing.testMode}
        onPress={() => { if (billing.pendingVerification) void billing.verify(); else setConfirm(true); }} testID="go-pro" />
    </> : null}
    {!billing.testMode && !billing.loading && !billing.error ? <Body muted>Purchases are not available in this build.</Body> : null}
    {billing.error ? <>
      <Message text={billing.error} />
      <Button label="Retry" icon="refresh-cw" variant="outline" disabled={disabled} onPress={billing.retry} testID="billing-retry" />
    </> : null}
    {billing.notice ? <View testID="billing-notice"><Body>{billing.notice}</Body></View> : null}
    {billing.testMode ? <Button label="Restore purchases" icon="refresh-cw" variant="outline"
      disabled={disabled} onPress={() => { void billing.restore(); }} testID="restore-purchases" /> : null}
    {live ? <Body muted>Finish your ride before managing purchases.</Body> : null}
    <Modal visible={confirm && !live && !!userId} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
      <View style={{ flex: 1, backgroundColor: C.scrim }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: space['6'] }}>
        <Panel glow style={{ gap: space['4'] }} testID="test-purchase-confirmation">
          <Heading level={3}>Test purchase</Heading>
          <Body>This is a Test Store purchase. You will not be charged.</Body>
          {billing.annual ? <Body>{tr('Go Pro — {price}/year', { price: billing.annual.product.priceString })}</Body> : null}
          <LegalLinks testIDPrefix="checkout-legal" />
          <Button label="Continue" disabled={disabled} onPress={() => { setConfirm(false); void billing.purchase(); }} testID="confirm-test-purchase" />
          <Button label="Cancel" variant="outline" onPress={() => setConfirm(false)} testID="cancel-test-purchase" />
        </Panel>
        </ScrollView>
      </View>
    </Modal>
  </View>;
}
