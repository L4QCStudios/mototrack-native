import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput,
  TextInputProps, TextStyle, View, ViewStyle, type AccessibilityRole, type AccessibilityState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import colors, { FONTS } from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { MediaImage } from '@/components/media';
import { errKind, type ErrKind } from '@/lib/data';
import { initials } from '@/lib/geo';
import type { Pt } from '@/lib/types';
import { useSettings, type IconKey } from '@/lib/theme';

const C = colors.dark;
export const tap = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const tick = () => { Haptics.selectionAsync().catch(() => {}); };
export const thud = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}); };
export const success = () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
export const warn = () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); };

/* ---------- cut-corner surface ---------- */
function cutPath(w: number, h: number, c: number, flat?: boolean) {
  const a = 0.5;
  if (flat) return `M${a},${a} H${w - a} V${h - a} H${a} Z`;
  return `M${a},${a} H${w - c} L${w - a},${c} V${h - a} H${c} L${a},${h - c} Z`;
}
export function CutBox({
  children, style, fill = C.card, stroke = C.border, cut = 14, flat, onPress, testID, strokeWidth = 1, accessibilityRole, accessibilityState,
}: {
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; fill?: string; stroke?: string; cut?: number;
  flat?: boolean; onPress?: () => void; testID?: string; strokeWidth?: number;
  accessibilityRole?: AccessibilityRole; accessibilityState?: AccessibilityState;
}) {
  const [s, setS] = useState({ w: 0, h: 0 });
  const inner = (pressed: boolean) => (
    <>
      {s.w > 0 && (
        <Svg width={s.w} height={s.h} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d={cutPath(s.w, s.h, cut, flat)} fill={fill} stroke={stroke} strokeWidth={strokeWidth} opacity={pressed ? 0.8 : 1} />
        </Svg>
      )}
      {children}
    </>
  );
  const onLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - s.w) > 0.5 || Math.abs(height - s.h) > 0.5) setS({ w: width, h: height });
  };
  if (onPress)
    return (
      <Pressable testID={testID} accessibilityRole={accessibilityRole} accessibilityState={accessibilityState} onLayout={onLayout} onPress={() => { tap(); onPress(); }}
        style={({ pressed }) => [style, pressed && { transform: [{ scale: 0.985 }] }]}>
        {({ pressed }) => inner(pressed)}
      </Pressable>
    );
  return <View testID={testID} accessibilityRole={accessibilityRole} accessibilityState={accessibilityState} onLayout={onLayout} style={style}>{inner(false)}</View>;
}

export function Panel({ children, style, glow, flat, onPress, padded = true, testID }: {
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean; flat?: boolean; onPress?: () => void; padded?: boolean; testID?: string;
}) {
  const t = useColors();
  return (
    <CutBox testID={testID} onPress={onPress} flat={flat} stroke={glow ? t.primary : C.border}
      style={[padded && { padding: 16 }, style]}>
      {children}
    </CutBox>
  );
}

/* ---------- type ---------- */
export function Caps({ children, style, color }: { children: React.ReactNode; style?: StyleProp<TextStyle>; color?: string }) {
  return <Text style={[s.caps, color ? { color } : null, style]}>{children}</Text>;
}
export function Display({ children, style, size = 34 }: { children: React.ReactNode; style?: StyleProp<TextStyle>; size?: number }) {
  return <Text style={[s.display, { fontSize: size, lineHeight: size * 1.02 }, style]}>{children}</Text>;
}
export function Body({ children, style, muted, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[s.body, muted && { color: C.mutedForeground }, style]}>{children}</Text>;
}
export function Mono({ children, style, accent, size = 22 }: { children: React.ReactNode; style?: StyleProp<TextStyle>; accent?: boolean; size?: number }) {
  const t = useColors();
  return <Text style={[s.mono, { fontSize: size }, accent && { color: t.primary }, style]}>{children}</Text>;
}

export function StatBlock({ label, value, unit, accent, size = 22 }: { label: string; value: string | number; unit?: string; accent?: boolean; size?: number }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Caps style={{ fontSize: 10 }}>{label}</Caps>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 4 }}>
        <Mono accent={accent} size={size} style={{ flexShrink: 1 }}>{value}</Mono>
        {unit ? <Text style={s.unit}>{unit}</Text> : null}
      </View>
    </View>
  );
}

/* ---------- buttons ---------- */
type BtnVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'soft';
export function Button({
  label, onPress, variant = 'primary', icon, disabled, loading, size = 'md', style, testID, full,
}: {
  label?: string; onPress?: () => void; variant?: BtnVariant; icon?: keyof typeof Feather.glyphMap; disabled?: boolean;
  loading?: boolean; size?: 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle>; testID?: string; full?: boolean;
}) {
  const t = useColors();
  const h = size === 'lg' ? 56 : size === 'sm' ? 36 : 46;
  const fill = variant === 'primary' ? t.primary : variant === 'soft' ? t.primary + '1F' : variant === 'danger' ? C.destructive + '1A' : 'transparent';
  const stroke = variant === 'primary' ? t.primary : variant === 'outline' ? C.border : variant === 'danger' ? C.destructive + '66' : variant === 'soft' ? t.primary + '55' : 'transparent';
  const fg = variant === 'primary' ? C.primaryForeground : variant === 'danger' ? C.destructive : variant === 'soft' ? t.primary : C.foreground;
  const off = disabled || loading;
  return (
    <View style={[full && { alignSelf: 'stretch' }, style, off && { opacity: 0.45 }]}>
      <CutBox testID={testID} cut={size === 'sm' ? 7 : 10} fill={fill} stroke={stroke}
        accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!loading }}
        onPress={off ? undefined : () => { if (variant === 'primary') thud(); onPress?.(); }}
        style={{ height: h, paddingHorizontal: size === 'sm' ? 12 : 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {loading ? <ActivityIndicator size="small" color={fg} /> : icon ? <Feather name={icon} size={size === 'sm' ? 14 : 17} color={fg} /> : null}
        {label ? <Text style={[s.btnLabel, { color: fg, fontSize: size === 'lg' ? 18 : size === 'sm' ? 13 : 15 }]}>{label}</Text> : null}
      </CutBox>
    </View>
  );
}

export function IconButton({ icon, onPress, label, active, testID, color }: { icon: keyof typeof Feather.glyphMap; onPress: () => void; label: string; active?: boolean; testID?: string; color?: string }) {
  const t = useColors();
  return (
    <Pressable testID={testID} accessibilityLabel={label} hitSlop={8} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.iconBtn, active && { borderColor: t.primary, backgroundColor: t.primary + '1A' }, pressed && { opacity: 0.6 }]}>
      <Feather name={icon} size={17} color={color ?? (active ? t.primary : C.foreground)} />
    </Pressable>
  );
}

export function Chip({ label, active, onPress, small, testID }: { label: string; active?: boolean; onPress?: () => void; small?: boolean; testID?: string }) {
  const t = useColors();
  const body = (
    <View style={[s.chip, small && { paddingVertical: 3, paddingHorizontal: 8 }, active && { backgroundColor: t.primary, borderColor: t.primary }]}>
      <Text style={[s.chipText, small && { fontSize: 11 }, active && { color: C.primaryForeground }]}>{label}</Text>
    </View>
  );
  if (!onPress) return body;
  return <Pressable testID={testID} hitSlop={4} onPress={() => { tick(); onPress(); }}>{body}</Pressable>;
}

export function ChipSelect<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T | ''; onChange: (v: T) => void; label?: string }) {
  return (
    <View style={{ gap: 8 }}>
      {label ? <Caps>{label}</Caps> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
        {options.map((o) => <Chip key={o} label={o} active={o === value} onPress={() => onChange(o)} />)}
      </ScrollView>
    </View>
  );
}

/* ---------- inputs ---------- */
export function Field({ label, hint, error, style, ...props }: TextInputProps & { label?: string; hint?: string; error?: string | null }) {
  const t = useColors();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Caps>{label}</Caps> : null}
      <TextInput
        placeholderTextColor={C.mutedForeground + 'AA'}
        selectionColor={t.primary}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        {...props}
        style={[s.input, props.multiline && { minHeight: 92, textAlignVertical: 'top', paddingTop: 12 }, focus && { borderColor: t.primary }, style]}
      />
      {error ? <Text style={s.error}>{error}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Message({ text, tone = 'error' }: { text?: string | null; tone?: 'error' | 'ok' | 'warn' }) {
  const t = useColors();
  if (!text) return null;
  const col = tone === 'ok' ? t.primary : tone === 'warn' ? C.warning : C.destructive;
  return (
    <View style={[s.msg, { borderColor: col + '55', backgroundColor: col + '12' }]}>
      <Feather name={tone === 'ok' ? 'check' : 'alert-triangle'} size={14} color={col} />
      <Text style={[s.body, { color: col, flex: 1, fontSize: 13 }]}>{text}</Text>
    </View>
  );
}

/* ---------- avatar / misc ---------- */
export function Avatar({ name, url, size = 36 }: { name?: string; url?: string; size?: number }) {
  const t = useColors();
  if (url) return <MediaImage uri={url} style={{ width: size, height: size, borderRadius: 3, backgroundColor: C.secondary }} contentFit="cover" />;
  return (
    <View style={{ width: size, height: size, borderRadius: 3, backgroundColor: C.secondary, borderWidth: 1, borderColor: t.primary + '44', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: FONTS.display, color: t.primary, fontSize: size * 0.42 }}>{initials(name)}</Text>
    </View>
  );
}

export function PulseDot() {
  const t = useColors();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1600, useNativeDriver: Platform.OS !== 'web' }));
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: t.primary,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }} />
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.primary }} />
    </View>
  );
}

export function Skeleton({ h = 80, style }: { h?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.9, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 0.4, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    a.start();
    return () => a.stop();
  }, [v]);
  return <Animated.View style={[{ height: h, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, opacity: v }, style]} />;
}
export function LoadingBlock({ label }: { label: string }) {
  return (
    <View style={{ gap: 12 }}>
      <Caps>{label}</Caps>
      <Skeleton h={140} />
      <Skeleton h={90} />
      <Skeleton h={90} />
    </View>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: keyof typeof Feather.glyphMap; title: string; description: string; action?: React.ReactNode }) {
  const t = useColors();
  return (
    <Panel style={{ alignItems: 'center', paddingVertical: 32, gap: 10 }}>
      <View style={{ width: 52, height: 52, borderWidth: 1, borderColor: t.primary + '55', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] }}>
        <View style={{ transform: [{ rotate: '-45deg' }] }}><Feather name={icon} size={22} color={t.primary} /></View>
      </View>
      <Text style={[s.display, { fontSize: 22, textAlign: 'center', marginTop: 6 }]}>{title}</Text>
      <Body muted style={{ textAlign: 'center', maxWidth: 300 }}>{description}</Body>
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </Panel>
  );
}

const ERR_COPY: Record<ErrKind, { icon: React.ComponentProps<typeof Feather>['name']; title: string; desc: string }> = {
  offline: { icon: 'wifi-off', title: 'Signal lost', desc: "We couldn't reach the server. Check your connection and try again." },
  session: { icon: 'log-in', title: 'Session expired', desc: 'Your sign-in has lapsed. Sign in again to see your crew and rides.' },
  permission: { icon: 'lock', title: 'Not available to you', desc: "This content is limited to its rider's chosen audience." },
  server: { icon: 'alert-triangle', title: 'Server trouble', desc: 'The server hit a problem on its side. Give it a moment and try again.' },
  config: { icon: 'settings', title: 'Unexpected response', desc: 'The app reached something that is not the Redline server. Try again shortly.' },
  unknown: { icon: 'alert-circle', title: 'Something went wrong', desc: "That didn't load. Try again in a moment." },
};

export function ErrorState({ onRetry, error }: { onRetry: () => void; error?: unknown }) {
  const k = error === undefined ? 'offline' : errKind(error);
  const c = ERR_COPY[k];
  return <EmptyState icon={c.icon as keyof typeof Feather.glyphMap} title={c.title} description={c.desc} action={k === 'session'
    ? <Button label="Sign in" icon="log-in" variant="outline" onPress={() => router.push('/login')} />
    : <Button label="Try again" icon="refresh-cw" variant="outline" onPress={onRetry} />} />;
}

export function SignInCTA({ text = 'Sign in to log your rides' }: { text?: string }) {
  const t = useColors();
  return (
    <Panel glow style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Feather name="lock" size={16} color={t.primary} />
        <Caps color={t.primary}>Guest mode</Caps>
      </View>
      <Display size={24}>{text}</Display>
      <Body muted>Browse roads and rides freely. An account lets you record, cheer your crew and keep a garage.</Body>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Sign in" icon="log-in" onPress={() => router.push('/login')} style={{ flex: 1 }} testID="cta-signin" />
        <Button label="Create account" variant="outline" onPress={() => router.push('/register')} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
      <Caps style={{ color: C.foreground, fontSize: 12 }}>{title}</Caps>
      {action ? (
        <Pressable hitSlop={8} onPress={() => { tick(); onAction?.(); }}>
          <Text style={[s.caps, { color: t.primary }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ---------- screen chrome ---------- */
export function useTopInset() {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'web' ? 67 : insets.top;
}
export function ScreenTop({ back, backLabel, right, brand }: { back?: boolean; backLabel?: string; right?: React.ReactNode; brand?: boolean }) {
  const top = useTopInset();
  const t = useColors();
  return (
    <View style={[s.top, { paddingTop: top + 6 }]}>
      {back ? (
        <Pressable hitSlop={10} onPress={() => { tick(); if (router.canGoBack()) router.back(); else router.replace('/'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} testID="back">
          <Feather name="chevron-left" size={20} color={t.primary} />
          <Text style={[s.caps, { color: C.foreground, fontSize: 12 }]}>{backLabel ?? 'Back'}</Text>
        </Pressable>
      ) : brand ? (
        <Pressable onPress={() => router.navigate('/')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <BrandMark size={30} />
          <Text style={[s.display, { fontSize: 20, letterSpacing: 4 }]}>REDLINE</Text>
        </Pressable>
      ) : <View />}
      <View style={{ flexDirection: 'row', gap: 8 }}>{right}</View>
    </View>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description?: string; actions?: React.ReactNode }) {
  const t = useColors();
  return (
    <View style={{ gap: 8, marginBottom: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 14, height: 2, backgroundColor: t.primary }} />
        <Caps color={t.primary}>{eyebrow}</Caps>
      </View>
      <Display size={36}>{title.toUpperCase()}</Display>
      {description ? <Body muted>{description}</Body> : null}
      {actions ? <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>{actions}</View> : null}
    </View>
  );
}

export function Grid() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: 40 }).map((_, i) => (
        <Line key={'v' + i} x1={i * 32} y1={0} x2={i * 32} y2={3000} stroke={C.border} strokeOpacity={0.35} strokeWidth={0.5} />
      ))}
      {Array.from({ length: 90 }).map((_, i) => (
        <Line key={'h' + i} x1={0} y1={i * 32} x2={2000} y2={i * 32} stroke={C.border} strokeOpacity={0.35} strokeWidth={0.5} />
      ))}
    </Svg>
  );
}

/* ---------- brand mark (user-selected icon) ---------- */
export function GlyphPath({ icon, color }: { icon: IconKey; color: string }) {
  switch (icon) {
    case 'helmet':
      return <><Path d="M14 38 C14 22 24 14 34 14 C44 14 50 22 50 32 L50 42 L30 42 L30 34 L14 38 Z" fill={color} /><Rect x={32} y={26} width={16} height={6} fill="#0B0E14" /></>;
    case 'bolt':
      return <Path d="M36 10 L18 36 L30 36 L26 54 L46 26 L34 26 Z" fill={color} />;
    case 'wheel':
      return <><Circle cx={32} cy={32} r={18} stroke={color} strokeWidth={6} fill="none" /><Circle cx={32} cy={32} r={5} fill={color} />
        <Line x1={32} y1={14} x2={32} y2={50} stroke={color} strokeWidth={3} /><Line x1={14} y1={32} x2={50} y2={32} stroke={color} strokeWidth={3} /></>;
    default:
      return <Path d="M14 44 L32 18 L50 44 L42 44 L32 30 L22 44 Z" fill={color} />;
  }
}
export function BrandMark({ size = 32, icon, accent }: { size?: number; icon?: IconKey; accent?: string }) {
  const st = useSettings();
  const col = accent ?? st.accentHex;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x={2} y={2} width={60} height={60} rx={12} fill="#0B0E14" stroke={col} strokeWidth={3} />
      <GlyphPath icon={icon ?? st.icon} color={col} />
    </Svg>
  );
}

/* ---------- telemetry graphics ---------- */
export function NeonTrace({ points, height = 140, live }: { points?: Pt[] | null; height?: number; live?: boolean }) {
  const t = useColors();
  const [w, setW] = useState(0);
  const pts = (points ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const padX = 14, padY = 14;
  const toXY = (p: Pt) => `${padX + p.x * (w - padX * 2)},${padY + p.y * (height - padY * 2)}`;
  const segments: Pt[][] = [];
  for (const point of pts) {
    if (!segments.length || point.breakBefore) segments.push([]);
    segments[segments.length - 1].push(point);
  }
  const first = pts[0], last = pts[pts.length - 1];
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, backgroundColor: C.background, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {Array.from({ length: Math.ceil(w / 24) }).map((_, i) => <Line key={'x' + i} x1={i * 24} y1={0} x2={i * 24} y2={height} stroke={C.border} strokeOpacity={0.5} strokeWidth={0.5} />)}
          {Array.from({ length: Math.ceil(height / 24) }).map((_, i) => <Line key={'y' + i} x1={0} y1={i * 24} x2={w} y2={i * 24} stroke={C.border} strokeOpacity={0.5} strokeWidth={0.5} />)}
          {pts.length >= 2 ? (
            <>
              {segments.filter(segment => segment.length >= 2).map((segment, index) => (
                <React.Fragment key={index}>
                  <Polyline points={segment.map(toXY).join(' ')} fill="none" stroke={t.primary} strokeOpacity={0.18} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
                  <Polyline points={segment.map(toXY).join(' ')} fill="none" stroke={t.primary} strokeOpacity={0.35} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
                  <Polyline points={segment.map(toXY).join(' ')} fill="none" stroke={t.primary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                </React.Fragment>
              ))}
              <Circle cx={padX + first.x * (w - padX * 2)} cy={padY + first.y * (height - padY * 2)} r={4} fill={C.background} stroke={t.primary} strokeWidth={2} />
              <Circle cx={padX + last.x * (w - padX * 2)} cy={padY + last.y * (height - padY * 2)} r={5} fill={t.primary} />
            </>
          ) : (
            <SvgText x={w / 2} y={height / 2 + 5} fill={C.mutedForeground} fontSize={13} fontFamily={FONTS.mono} textAnchor="middle" letterSpacing={3}>
              {live ? 'AWAITING GPS' : 'NO TRACE'}
            </SvgText>
          )}
        </Svg>
      )}
    </View>
  );
}

export function TelemetryDial({ speed, live, size = 230 }: { speed: number; live?: boolean; size?: number }) {
  const t = useColors();
  const max = 120, start = 135, sweep = 270;
  const cx = size / 2, cy = size / 2, r = size / 2 - 18;
  const pol = (deg: number, rr: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) };
  };
  const arc = (from: number, to: number, rr: number) => {
    const a = pol(from, rr), b = pol(to, rr);
    return `M${a.x},${a.y} A${rr},${rr} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x},${b.y}`;
  };
  const v = Math.max(0, Math.min(max, speed));
  const ang = start + (v / max) * sweep;
  const rl = start + (100 / max) * sweep;
  return (
    <View style={{ width: size, height: size * 0.86, alignItems: 'center' }}>
      <Svg width={size} height={size}>
        <Path d={arc(start, start + sweep, r)} stroke={C.secondary} strokeWidth={10} fill="none" />
        <Path d={arc(rl, start + sweep, r)} stroke={C.destructive} strokeOpacity={0.75} strokeWidth={10} fill="none" />
        {v > 0.3 && <Path d={arc(start, ang, r)} stroke={t.primary} strokeWidth={10} fill="none" />}
        {Array.from({ length: 13 }).map((_, i) => {
          const d = start + (i / 12) * sweep;
          const a = pol(d, r - 12), b = pol(d, r - (i % 2 === 0 ? 24 : 18));
          const lp = pol(d, r - 36);
          return (
            <React.Fragment key={i}>
              <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={i >= 10 ? C.destructive : C.mutedForeground} strokeWidth={i % 2 === 0 ? 2 : 1} />
              {i % 2 === 0 && <SvgText x={lp.x} y={lp.y + 4} fontSize={10} fill={C.mutedForeground} fontFamily={FONTS.mono} textAnchor="middle">{i * 10}</SvgText>}
            </React.Fragment>
          );
        })}
        {(() => { const n = pol(ang, r - 8); return <Line x1={cx} y1={cy} x2={n.x} y2={n.y} stroke={t.primary} strokeWidth={2} strokeOpacity={0.5} />; })()}
        <Circle cx={cx} cy={cy} r={5} fill={t.primary} />
      </Svg>
      <View style={{ position: 'absolute', top: size * 0.52, alignItems: 'center' }}>
        <Text style={[s.mono, { fontSize: 46, color: C.foreground, lineHeight: 52 }]}>{Math.round(v)}</Text>
        <Caps style={{ letterSpacing: 4 }}>MPH</Caps>
      </View>
      {live ? (
        <View style={{ position: 'absolute', top: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.destructive, paddingHorizontal: 6, paddingVertical: 2 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.destructive }} />
          <Text style={[s.caps, { color: C.destructive, fontSize: 10 }]}>LIVE</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => <Feather key={i} name="star" size={size} color={i <= Math.round(value) ? C.warning : C.border} />)}
    </View>
  );
}

export const s = StyleSheet.create({
  caps: { fontFamily: FONTS.heading, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: C.mutedForeground },
  display: { fontFamily: FONTS.display, color: C.foreground, letterSpacing: 0.5 },
  body: { fontFamily: FONTS.body, fontSize: 15, lineHeight: 22, color: C.foreground },
  mono: { fontFamily: FONTS.monoBold, color: C.foreground, letterSpacing: -0.6 },
  unit: { fontFamily: FONTS.heading, fontSize: 11, color: C.mutedForeground, letterSpacing: 1.5 },
  btnLabel: { fontFamily: FONTS.display, letterSpacing: 1.6, textTransform: 'uppercase' },
  iconBtn: { width: 38, height: 38, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderRadius: 3 },
  chip: { borderWidth: 1, borderColor: C.border, backgroundColor: C.secondary, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 2 },
  chipText: { fontFamily: FONTS.heading, fontSize: 13, letterSpacing: 1, color: C.foreground, textTransform: 'uppercase' },
  input: { borderWidth: 1, borderColor: C.input, backgroundColor: C.background, color: C.foreground, fontFamily: FONTS.body, fontSize: 15, paddingHorizontal: 12, minHeight: 46, borderRadius: 3 },
  error: { fontFamily: FONTS.bodyMed, fontSize: 12, color: C.destructive },
  hint: { fontFamily: FONTS.body, fontSize: 12, color: C.mutedForeground },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, padding: 10, borderRadius: 3 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 10 },
  screen: { flex: 1, backgroundColor: C.background },
  content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 140, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
