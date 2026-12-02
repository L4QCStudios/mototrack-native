import { useSSO } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Logo } from '@workspace/mototrack-ui/components/native/logo';
import { C, M, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop } from '@/components/ui';
import { LegalLinks } from '@/components/LegalLinks';

WebBrowser.maybeCompleteAuthSession();

export function clerkMsg(e: unknown, fallback: string) {
  const x = e as { longMessage?: string; message?: string; errors?: { longMessage?: string; message?: string }[] } | null;
  return x?.errors?.[0]?.longMessage || x?.errors?.[0]?.message || x?.longMessage || x?.message || fallback;
}
const BOOTSTRAP_PARAMS = ['access_token', 'clear_access_token', 'app_id', 'app_base_url', 'functions_version', 'from_url', 'returnTo'];
let pendingReturnTo = '/';
let completedSessionId: string | undefined;
export function safeReturnTo(value: unknown) {
  if (typeof value !== 'string' || value.includes('\\')) return '/';
  try {
    const origin = Platform.OS === 'web' ? window.location.origin : 'https://redline.invalid';
    const url = new URL(value, origin);
    if (url.origin !== origin || !url.pathname.startsWith('/') || url.pathname.startsWith('//')) return '/';
    if (['/login', '/register', '/forgot-password', '/reset-password'].includes(url.pathname.replace(/\/$/, ''))) return '/';
    BOOTSTRAP_PARAMS.forEach(key => url.searchParams.delete(key));
    return url.pathname + url.search + url.hash;
  } catch { return '/'; }
}
export const goHome = () => {
  const destination = pendingReturnTo;
  // One destination-aware action: pop to it when present, otherwise replace.
  // canDismiss() + dismissAll() races the navigator remount when auth changes.
  router.dismissTo(destination as Href);
  pendingReturnTo = '/';
};
export function finalizeNav({ session, decorateUrl }: { session?: { id?: string; currentTask?: unknown } | null; decorateUrl: (u: string) => string }) {
  if (session?.currentTask) return;
  if (session?.id && session.id === completedSessionId) return;
  const url = decorateUrl(pendingReturnTo);
  if (url.startsWith('http') && Platform.OS === 'web') { window.location.replace(url); pendingReturnTo = '/'; }
  else goHome();
  // Only consume a completion after navigation was successfully queued.
  if (session?.id) completedSessionId = session.id;
}

export function AuthShell({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: string; children: React.ReactNode }) {
  const params = useLocalSearchParams<{ returnTo?: string; from_url?: string }>();
  useEffect(() => {
    const target = params.returnTo ?? params.from_url;
    if (target !== undefined) pendingReturnTo = safeReturnTo(target);
  }, [params.returnTo, params.from_url]);
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Back" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: space['6'], gap: space['4'], paddingBottom: space['8'] }} bottomOffset={space['8']}>
        <View style={{ alignItems: 'center', gap: space['3'], marginTop: space['2'] }}>
          <Logo size={M.emptyMark} />
        </View>
        <Panel glow style={{ gap: space['4'], padding: space['6'] }}>
          <View style={{ gap: space['2'] }}>
            <Caps>{eyebrow}</Caps>
            <Heading level={1}>{title}</Heading>
            {sub ? <Text style={[s.body, { color: C.muted }]}>{sub}</Text> : null}
          </View>
          {children}
        </Panel>
        <LegalLinks />
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

export function Divider() {
  return (
    <View style={[s.row, { gap: space['3'] }]}>
      <View style={{ flex: 1, height: M.border, backgroundColor: C.border }} />
      <Caps>or</Caps>
      <View style={{ flex: 1, height: M.border, backgroundColor: C.border }} />
    </View>
  );
}

export function GoogleButton() {
  const { startSSOFlow } = useSSO();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void WebBrowser.warmUpAsync();
    return () => { void WebBrowser.coolDownAsync(); };
  }, []);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const { createdSessionId, setActive } = await startSSOFlow({ strategy: 'oauth_google', redirectUrl: AuthSession.makeRedirectUri({ scheme: 'redline', path: 'sso-callback' }) });
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId, navigate: finalizeNav });
      } else {
        router.push('/mfa');
      }
    } catch (e) { setErr(clerkMsg(e, 'Unable to sign in with Google')); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space['2'] }}>
      <Button label="Continue with Google" icon="chrome" variant="neutral" onPress={go} loading={busy} testID="google" />
      <Message text={err} />
    </View>
  );
}
