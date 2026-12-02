import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, s, space, T } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop, SignInCTA, content } from '@/components/ui';
import { monthLabel, useUsage } from '@/lib/usage';
import { ProPurchaseActions } from '@/components/pro-purchases';
import { LegalLinks } from '@/components/LegalLinks';

export default function Upgrade() {
  const { userId } = useAuth();
  const u = useUsage();
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/'));
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Back" />
      <ScrollView contentContainerStyle={content}>
        {!userId ? <SignInCTA text="Sign in to track your monthly rides" /> : !u.usage ? (
          u.usageError ? <Panel style={{ gap: space['3'] }}><Body muted>Couldn't load your ride allowance.</Body><Button label="Retry" icon="refresh-cw" variant="outline" onPress={() => { void u.refetchUsage(); }} /></Panel>
            : <LoadingBlock label="Checking your rides…" />
        ) : u.isPro ? (
          <Panel glow style={{ gap: space['3'] }} testID="pro-active">
            <Caps>Pro active</Caps>
            <Heading level={1}>Unlimited rides</Heading>
            <Body muted>No ads while Pro is active.{u.usage.pro_expires_at ? ' Active until ' + new Date(u.usage.pro_expires_at).toUTCString() + '.' : ''}</Body>
            <ProPurchaseActions active />
            <Button label="Back to riding" icon="arrow-left" onPress={back} />
          </Panel>
        ) : (
          <>
            <Caps>{monthLabel(u.usage.month)}</Caps>
            <Heading level={1}>{u.usage.can_start ? 'Rides this month' : "You've used your free rides this month."}</Heading>
            <Mono size={T.h3.size}>{'Rides Used: ' + u.usage.used + ' / ' + u.usage.allowed + ' this month'}</Mono>
            <Body muted>Resets {new Date(u.usage.next_reset_at).toUTCString()}. Short rides under 0.5 miles never use a free ride, and your saved rides always stay yours.</Body>
            <Panel glow style={{ gap: space['3'] }}><ProPurchaseActions /></Panel>
            <Panel style={{ gap: space['3'] }} testID="reward-unavailable">
              <Caps>Extra rides from ads</Caps>
              <Body muted>Ad-based extra rides are not available yet. Your five free monthly rides and any existing credits are unchanged.</Body>
              <Button label="Rewarded ads unavailable" icon="play-circle" variant="outline" size="lg" disabled testID="watch-ad-unavailable" />
              <Body muted>No ad tracking or video ads are running. When available, ads will be optional, never interrupt recording, and may affect music playback while a video plays.</Body>
            </Panel>
            {u.recPhase === 'live' ? <Body muted>A ride is in progress. Your recording stays on the recorder.</Body> : null}
            {u.usage.can_start ? <Button label="Back" variant="outline" icon="arrow-left" onPress={back} /> : null}
            <Text style={[s.hint, { color: C.muted }]}>Any ride already on the recorder is kept while you're here.</Text>
          </>
        )}
        <LegalLinks />
      </ScrollView>
    </View>
  );
}
