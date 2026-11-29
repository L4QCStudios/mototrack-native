import React, { useEffect } from 'react';
import { AccessibilityInfo, Modal, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { TOUR_STEPS } from '@/lib/tour-content';
import { tr, useLocaleSnapshot } from '@/lib/localization/runtime';

export type AppTourViewProps = {
  visible: boolean;
  step: number;
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onFinish: () => void;
  onExplore: () => void;
  onCloseForNow: () => void;
};

const WEB_TOP = 67;
const WEB_BOTTOM = 34;

export function AppTourView({ visible, step, busy, error, onBack, onNext, onSkip, onFinish, onExplore, onCloseForNow }: AppTourViewProps) {
  const locale = useLocaleSnapshot();
  const insets = useSafeAreaInsets();
  const total = TOUR_STEPS.length;
  const index = Math.min(Math.max(step, 0), total - 1);
  const source = TOUR_STEPS[index];
  const current = { ...source, section: tr(source.section), title: tr(source.title),
    body: source.body.map(line => tr(line)), note: source.note ? tr(source.note) : source.note };
  const first = index === 0;
  const last = index === total - 1;
  const web = Platform.OS === 'web';
  const top = (web ? WEB_TOP : insets.top) + space['3'];
  const bottom = (web ? WEB_BOTTOM : insets.bottom) + space['4'];
  const progress = tr('Step {p0} of {p1}', { p0: index + 1, p1: total });
  useEffect(() => {
    if (visible && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(`${progress}. ${current.section}. ${current.title}`);
  }, [visible, progress, current.section, current.title]);

  return (
    <Modal visible={visible} animationType="none" presentationStyle="fullScreen" onRequestClose={() => { if (!busy) onSkip(); }} statusBarTranslucent>
      <View style={[s.screen, { direction: locale.direction }]} testID="app-tour" accessibilityViewIsModal onAccessibilityEscape={() => { if (!busy) onSkip(); }}>
        <ScrollView contentContainerStyle={[s.content, { paddingTop: top, paddingBottom: bottom }]} keyboardShouldPersistTaps="handled">
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Caps color={C.teal}>App tour</Caps>
            <Button size="sm" variant="ghost" label="Skip tour" onPress={onSkip} disabled={busy} accessibilityLabel="Skip the app tour" testID="tour-skip" />
          </View>

          <View accessibilityRole="progressbar" accessibilityLabel={progress}
            accessibilityValue={{ min: 1, max: total, now: index + 1 }} style={{ flexDirection: 'row', gap: space['2'] }}>
            {TOUR_STEPS.map((t, i) => (
              <View key={t.id} style={{ flex: 1, height: space['1'], borderRadius: radii.control, backgroundColor: i <= index ? C.orange : C.border }} />
            ))}
          </View>

          <View accessibilityLiveRegion="polite" accessible accessibilityLabel={`${progress}. ${current.section}. ${current.title}`} style={{ gap: space['2'] }}>
            <Text style={s.caps}>{progress} · {current.section}</Text>
            <Heading level={1}>{current.title}</Heading>
          </View>

          <Panel style={{ gap: space['3'] }}>
            {current.body.map((line) => <Body key={line}>{line}</Body>)}
            <Text style={s.hint}>{current.note}</Text>
          </Panel>

          <Button label={`Open ${current.section}`} icon="external-link" variant="outline" onPress={onExplore} disabled={busy}
            accessibilityLabel={`Pause the tour and open ${current.section}`} testID="tour-explore" />

          {error ? (
            <View style={{ gap: space['3'] }}>
              <Alert variant="danger" title="Could not confirm your choice">
                {error + ' Retrying is safe, or close for now. It may appear again if your choice was not saved.'}
              </Alert>
              <Button label="Close for now" icon="x" variant="neutral" onPress={onCloseForNow} disabled={busy}
                accessibilityLabel="Close the tour for now. It may appear again." testID="tour-close-for-now" />
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: space['3'], minHeight: M.touch }}>
            <Button label="Back" icon="arrow-left" variant="outline" onPress={onBack} disabled={busy || first} style={{ flex: 1 }}
              accessibilityLabel="Previous step" testID="tour-back" />
            {last
              ? <Button label="Finish" icon="check" onPress={onFinish} loading={busy} disabled={busy} style={{ flex: 1 }} accessibilityLabel="Finish the app tour" testID="tour-finish" />
              : <Button label="Next" icon="arrow-right" onPress={onNext} disabled={busy} style={{ flex: 1 }} accessibilityLabel="Next step" testID="tour-next" />}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export function AppTourResume({ onResume, onDismiss }: { onResume: () => void; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Panel style={{ gap: space['3'], paddingBottom: space['4'] + (Platform.OS === 'web' ? WEB_BOTTOM : insets.bottom) }} testID="tour-resume">
      <Caps style={{ color: C.chalk }}>App tour paused</Caps>
      <Body muted>Continue when ready. Closing for now does not mark the tour complete; it may appear again.</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['3'] }}>
        <Button label="Continue app tour" icon="play" onPress={onResume} style={{ flexGrow: 1 }} testID="tour-resume-continue" />
        <Button label="Close for now" variant="ghost" onPress={onDismiss} style={{ flexGrow: 1 }} testID="tour-resume-dismiss" />
      </View>
    </Panel>
  );
}
