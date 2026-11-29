import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar as AvatarBase } from '@workspace/mototrack-ui/components/native/avatar';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { tick } from '@workspace/mototrack-ui/components/native/haptics';
import { Logo } from '@workspace/mototrack-ui/components/native/logo';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { MediaImage } from '@/components/media';
import { errKind, type ErrKind } from '@/lib/data';
import { tr, useLocaleSnapshot } from '@/lib/localization/runtime';

/* App-specific compositions only: router, auth, error copy and protected media. */

/** Avatar with authenticated media. Photos always go through MediaImage. */
export function Avatar({ name, url, size = M.avatar }: { name?: string; url?: string; size?: number }) {
  return <AvatarBase name={name} size={size}
    image={url ? <MediaImage uri={url} style={{ width: size, height: size, borderRadius: radii.pill, backgroundColor: C.border }} contentFit="cover" /> : undefined} />;
}

const ERR_COPY: Record<ErrKind, { title: string; desc: string }> = {
  offline: { title: 'Signal lost', desc: "We couldn't reach the server. Check your connection and try again." },
  session: { title: 'Session expired', desc: 'Your sign-in has lapsed. Sign in again to see your crew and rides.' },
  permission: { title: 'Not available to you', desc: "This content is limited to its rider's chosen audience." },
  server: { title: 'Server trouble', desc: 'The server hit a problem on its side. Give it a moment and try again.' },
  config: { title: 'Unexpected response', desc: 'The app reached something that is not the MotoTrack server. Try again shortly.' },
  unknown: { title: 'Something went wrong', desc: "That didn't load. Try again in a moment." },
};

export function ErrorState({ onRetry, error }: { onRetry: () => void; error?: unknown }) {
  const k = error === undefined ? 'offline' : errKind(error);
  const c = ERR_COPY[k];
  return <EmptyState title={tr(c.title)} description={tr(c.desc)} action={k === 'session'
    ? <Button label="Sign in" icon="log-in" onPress={() => router.push('/login')} />
    : <Button label="Try again" icon="refresh-cw" onPress={onRetry} />} />;
}

export function SignInCTA({ text = 'Sign in to log your rides' }: { text?: string }) {
  return (
    <Panel glow style={{ gap: space['3'] }}>
      <View style={s.row}>
        <Feather name="lock" size={M.icon} color={C.orange} />
        <Caps color={C.chalk}>Guest mode</Caps>
      </View>
      <Heading level={2}>{tr(text)}</Heading>
      <Body muted>Browse rides freely. An account lets you record, cheer your crew and keep a garage.</Body>
      <View style={{ flexDirection: 'row', gap: space['3'], flexWrap: 'wrap' }}>
        <Button label="Sign in" icon="log-in" onPress={() => router.push('/login')} style={{ flex: 1 }} testID="cta-signin" />
        <Button label="Create account" variant="neutral" onPress={() => router.push('/register')} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

/* ---------- screen chrome ---------- */
export function useTopInset() {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'web' ? M.tabBar : insets.top;
}
/** Scroll content style: shared s.content plus clearance for the floating tab bar. */
export const content = [s.content, { paddingBottom: M.tabBar + space['8'] * 2 }];
export function ScreenTop({ back, backLabel, right, brand }: { back?: boolean; backLabel?: string; right?: React.ReactNode; brand?: boolean }) {
  const locale = useLocaleSnapshot();
  const top = useTopInset();
  return (
    <View style={[s.top, { paddingTop: top + space['2'] }]}>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel={backLabel ?? 'Back'} onPress={() => { tick(); if (router.canGoBack()) router.back(); else router.replace('/'); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space['1'], minHeight: M.touch, minWidth: M.touch }} testID="back">
          <Feather name={locale.direction === 'rtl' ? 'chevron-right' : 'chevron-left'} size={M.icon} color={C.orange} />
          <Text style={s.label}>{backLabel ?? 'Back'}</Text>
        </Pressable>
      ) : brand ? (
        <Pressable accessibilityRole="button" accessibilityLabel="MotoTrack home" onPress={() => router.navigate('/')} style={{ minHeight: M.touch, justifyContent: 'center' }}>
          <Logo size={space['8']} />
        </Pressable>
      ) : <View />}
      <View style={{ flexDirection: 'row', gap: space['2'] }}>{right}</View>
    </View>
  );
}
