import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, View } from 'react-native';
import { Logo } from '@workspace/mototrack-ui/components/native/logo';
import { Spinner, useReducedMotion } from '@workspace/mototrack-ui/components/native/loading';
import { C, space } from '@workspace/mototrack-ui/components/native/theme';
import { STARTUP_ENTER_MS, STARTUP_HOLD_MS, STARTUP_EXIT_MS, BOOT_PLACEHOLDER_ID } from '@/lib/startup-config';
export { STARTUP_ENTER_MS, STARTUP_HOLD_MS, STARTUP_EXIT_MS, BOOT_PLACEHOLDER_ID } from '@/lib/startup-config';

/**
 * Branded launch sequence (visual only; never gates providers, routing or data).
 *
 * Timing constants (ms):
 * - STARTUP_ENTER_MS: mark fades/settles in.
 * - STARTUP_HOLD_MS: brief hold before handing off.
 * - STARTUP_EXIT_MS: overlay fades out over the already-mounted app.
 * Total is under one second. Reduced motion skips the animation and removes the overlay at once.
 *
 * Test IDs:
 * - startup-overlay: one-time cold-launch overlay (absent after it finishes).
 * - startup-loading: branded loading view used while AuthBridge prepares the session.
 * - Web: #mt-boot static placeholder in +html, removed once a branded RN view lays out.
 */
const native = Platform.OS !== 'web';
/** Module scope: once per cold JS launch, never on remounts, resumes or account switches. */
let played = false;

/** Fades out and removes the static web boot placeholder. No-op on native. */
export function handOffBootPlaceholder() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const el = document.getElementById(BOOT_PLACEHOLDER_ID);
  if (!el || el.dataset.leaving) return;
  el.dataset.leaving = '1';
  el.style.pointerEvents = 'none';
  el.style.opacity = '0';
  setTimeout(() => el.remove(), STARTUP_EXIT_MS);
}

/** Branded loading surface replacing the bare spinner. Readiness logic stays with the caller. */
export function BrandedLoading({ label = 'Loading' }: { label?: string }) {
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return (
    <View testID="startup-loading" onLayout={handOffBootPlaceholder}
      style={{ flex: 1, backgroundColor: C.asphalt, alignItems: 'center', justifyContent: 'center', gap: space['8'] }}>
      <Logo />
      {active ? <Spinner label={label} showLabel /> : null}
    </View>
  );
}

/** Providers and deep links mount underneath; intercept taps on obscured controls. */
export function StartupOverlay({ onFinished }: { onFinished?: () => void } = {}) {
  const [show, setShow] = useState(!played);
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(1)).current;
  useEffect(() => { if (!show) onFinished?.(); }, [show, onFinished]);

  useEffect(() => {
    if (!show) return;
    played = true;
    let live = true;
    const finish = () => { if (live) setShow(false); };
    if (AppState.currentState === 'background' || AppState.currentState === 'inactive') { finish(); return; }
    if (reduced) {
      v.setValue(1);
      const t = setTimeout(finish, 0);
      return () => { live = false; clearTimeout(t); };
    }
    const anim = Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: STARTUP_ENTER_MS, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
      Animated.delay(STARTUP_HOLD_MS),
      Animated.timing(out, { toValue: 0, duration: STARTUP_EXIT_MS, easing: Easing.in(Easing.quad), useNativeDriver: native }),
    ]);
    anim.start(({ finished }) => { if (finished) finish(); });
    // Backgrounded mid-sequence: stop motion and let the app through.
    const sub = AppState.addEventListener('change', st => { if (st !== 'active') { anim.stop(); finish(); } });
    return () => { live = false; anim.stop(); sub.remove(); };
  }, [show, reduced, v, out]);

  if (!show) return null;
  return (
    <Animated.View testID="startup-overlay" pointerEvents="auto" onLayout={handOffBootPlaceholder}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: C.asphalt, alignItems: 'center', justifyContent: 'center', opacity: out }]}>
      <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [space['3'], 0] }) },
        { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
        <Logo label="" />
      </Animated.View>
    </Animated.View>
  );
}
