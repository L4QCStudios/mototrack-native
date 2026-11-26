import { useSSO } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { BrandMark, Button, Caps, Display, Grid, Message, Panel, ScreenTop, s } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';

WebBrowser.maybeCompleteAuthSession();
const C = colors.dark;

export function clerkMsg(e: unknown, fallback: string) {
  const x = e as { longMessage?: string; message?: string; errors?: { longMessage?: string; message?: string }[] } | null;
  return x?.errors?.[0]?.longMessage || x?.errors?.[0]?.message || x?.longMessage || x?.message || fallback;
}
const BOOTSTRAP_PARAMS = ['access_token', 'clear_access_token', 'app_id', 'app_base_url', 'functions_version', 'from_url', 'returnTo'];
let pendingReturnTo = '/';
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
  pendingReturnTo = '/';
  if (router.canDismiss()) router.dismissAll();
  router.replace(destination as Href);
};
export function finalizeNav({ session, decorateUrl }: { session?: { currentTask?: unknown } | null; decorateUrl: (u: string) => string }) {
  if (session?.currentTask) return;
  const url = decorateUrl(pendingReturnTo);
  if (url.startsWith('http') && Platform.OS === 'web') { pendingReturnTo = '/'; window.location.href = url; }
  else goHome();
}

export function AuthShell({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: string; children: React.ReactNode }) {
  const t = useColors();
  const params = useLocalSearchParams<{ returnTo?: string; from_url?: string }>();
  useEffect(() => {
    const target = params.returnTo ?? params.from_url;
    if (target !== undefined) pendingReturnTo = safeReturnTo(target);
  }, [params.returnTo, params.from_url]);
  return (
    <View style={s.screen}>
      <Grid />
      <ScreenTop back backLabel="Back" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 60 }} bottomOffset={30}>
        <View style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
          <BrandMark size={56} />
          <Text style={[s.display, { fontSize: 18, letterSpacing: 6, color: t.primary }]}>REDLINE</Text>
        </View>
        <Panel glow style={{ gap: 16, padding: 20 }}>
          <View style={{ gap: 6 }}>
            <Caps color={t.primary}>{eyebrow}</Caps>
            <Display size={32}>{title.toUpperCase()}</Display>
            {sub ? <Text style={[s.body, { color: C.mutedForeground }]}>{sub}</Text> : null}
          </View>
          {children}
        </Panel>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

export function Divider() {
  return (
    <View style={[s.row, { gap: 10 }]}>
      <View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
      <Caps>or</Caps>
      <View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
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
        await setActive({ session: createdSessionId, navigate: async ({ session }) => { if (session?.currentTask) return; goHome(); } });
      } else {
        router.push('/mfa');
      }
    } catch (e) { setErr(clerkMsg(e, 'Unable to sign in with Google')); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 8 }}>
      <Button label="Continue with Google" icon="chrome" variant="outline" onPress={go} loading={busy} testID="google" />
      <Message text={err} />
    </View>
  );
}
