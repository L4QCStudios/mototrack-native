import { Feather } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { useCompleteSimulatedRideReward } from '@workspace/api-client-react';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, s, space, T } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop, SignInCTA, content } from '@/components/ui';
import { errMsg } from '@/lib/data';
import { monthLabel, useUsage } from '@/lib/usage';

const newKey = () => 'reward-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);

export default function Upgrade() {
  const { userId } = useAuth();
  const u = useUsage();
  const reward = useCompleteSimulatedRideReward();
  // One key per simulated presentation; kept after a failed request so a retry replays it.
  const keyRef = useRef<string | null>(null);
  const attemptedRef = useRef(false);
  const latch = useRef(false);
  const [sim, setSim] = useState<'closed' | 'presenting' | 'completing' | 'done'>('closed');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const busy = sim === 'completing';
  const [proNote, setProNote] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/'));
  useEffect(() => {
    // Do not leave a hidden presentation blocking the next ad after a live ride.
    // Keep any already-sent key so an uncertain completion remains retry-safe.
    if (!userId || u.isPro || u.recPhase === 'live') setSim('closed');
  }, [userId, u.isPro, u.recPhase]);

  const present = () => {
    if (sim === 'presenting' || sim === 'completing') return;
    if (!keyRef.current) { keyRef.current = newKey(); attemptedRef.current = false; }
    setErr(null); setOk(null); setSim('presenting');
  };
  const cancel = () => {
    if (latch.current) return;
    // Nothing is granted on cancel. A never-sent key is dropped; a sent one is kept for replay.
    if (!attemptedRef.current) keyRef.current = null;
    setSim('closed');
  };
  const complete = async () => {
    if (latch.current || sim !== 'presenting' || !keyRef.current) return;
    latch.current = true; setSim('completing'); setErr(null);
    const replay = attemptedRef.current;
    attemptedRef.current = true;
    try {
      const r = await reward.mutateAsync({ data: { idempotency_key: keyRef.current, simulation_completed: true } });
      u.setUsage(r.usage);
      keyRef.current = null; attemptedRef.current = false;
      if (r.granted || replay && r.completed_month === r.usage.month) {
        setOk('Extra ride unlocked! You now have 1 extra ride.'); success();
        if (replay && !r.granted) void u.refetchUsage();
      } else { setErr(r.message || 'No extra ride was granted.'); warn(); }
      setSim('done');
    } catch (e) {
      setErr(errMsg(e, 'Could not unlock an extra ride.') + ' Retry to finish this same ad.'); warn();
      setSim('presenting');
    } finally { latch.current = false; }
  };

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
            <Button label="Back to riding" icon="arrow-left" onPress={back} />
          </Panel>
        ) : (
          <>
            <Caps>{monthLabel(u.usage.month)}</Caps>
            <Heading level={1}>{u.usage.can_start ? 'Rides this month' : "You've used your 5 free rides this month."}</Heading>
            <Mono size={T.h3.size}>{'Rides Used: ' + u.usage.used + ' / ' + u.usage.allowed + ' this month'}</Mono>
            <Body muted>Resets {new Date(u.usage.next_reset_at).toUTCString()}. Short rides under 0.5 miles never use a free ride, and your saved rides always stay yours.</Body>

            <Panel glow style={{ gap: space['3'] }}>
              <Button label="Go Pro - $34.99/year - Unlimited Rides + No Ads" icon="zap" size="lg" onPress={() => setProNote(true)} testID="go-pro" />
              <Text style={s.hint}>No ads while Pro is active.</Text>
              {proNote ? (
                <View style={[s.row, { gap: space['2'], alignItems: 'flex-start' }]} testID="pro-placeholder">
                  <Feather name="info" size={M.icon} color={C.orange} style={{ marginTop: space['1'] }} />
                  <Body muted style={{ flex: 1 }}>Payments aren't live yet. This is a placeholder: nothing was charged and Pro access was not granted.</Body>
                </View>
              ) : null}
            </Panel>

            {u.recPhase === 'live' ? (
              <Panel style={{ gap: space['2'] }} testID="reward-live-note">
                <Body muted>A ride is in progress. Finish or discard it first to unlock an extra ride.</Body>
              </Panel>
            ) : <Panel style={{ gap: space['3'] }}>
              <Button label="Watch Ad to Unlock 1 Extra Ride" icon="play-circle" variant="outline" size="lg" disabled={sim === 'presenting' || busy} onPress={present} testID="watch-ad" />
              <Text style={s.hint}>Simulated ad: no real video plays. Completing it adds one ride to this month.</Text>
              {ok ? <View style={[s.row, { gap: space['2'] }]}><Feather name="check-circle" size={M.icon} color={C.orange} /><Text style={[s.body, { color: C.orange, flex: 1 }]} testID="reward-ok">{ok}</Text></View> : null}
              {sim !== 'presenting' && sim !== 'completing' ? <Message text={err} /> : null}
            </Panel>}
            <Modal visible={(sim === 'presenting' || sim === 'completing') && u.recPhase !== 'live'} transparent animationType="fade" onRequestClose={cancel}>
              <View style={{ flex: 1, backgroundColor: C.scrim, alignItems: 'center', justifyContent: 'center', padding: space['6'] }}>
                <Panel glow style={{ gap: space['4'], width: '100%', maxWidth: 380, alignItems: 'center', paddingVertical: space['8'] }} testID="sim-ad">
                  <Caps color={C.muted}>Simulated ad</Caps>
                  <Heading level={3} style={{ textAlign: 'center' }}>Placeholder rewarded ad</Heading>
                  <Body muted style={{ textAlign: 'center' }}>No real ad plays. Tap complete to finish the simulation, or cancel and nothing is unlocked.</Body>
                  <Message text={err} />
                  <Button label={busy ? 'Completing…' : err ? 'Retry completion' : 'Complete simulated ad'} icon="check" loading={busy} disabled={busy} onPress={complete} testID="sim-ad-complete" full />
                  <Button label="Cancel" variant="outline" disabled={busy} onPress={cancel} testID="sim-ad-cancel" full />
                </Panel>
              </View>
            </Modal>
            {u.usage.can_start ? <Button label="Back" variant="outline" icon="arrow-left" onPress={back} /> : null}
            <Text style={[s.hint, { color: C.muted }]}>Any ride already on the recorder is kept while you're here.</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}
