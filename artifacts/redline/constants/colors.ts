/**
 * REDLINE instrument-cluster tokens. Dark by design: near-black navy cockpit
 * with a single user-themeable neon accent (default lime #CCFF00).
 */
const base = {
  text: '#F2F4F7',
  tint: '#CCFF00',
  background: '#0B0E14',
  foreground: '#F2F4F7',
  card: '#161C27',
  cardForeground: '#F2F4F7',
  popover: '#141A24',
  primary: '#CCFF00',
  primaryForeground: '#0B0E14',
  secondary: '#1D2330',
  secondaryForeground: '#F2F4F7',
  muted: '#1D2330',
  mutedForeground: '#949CAB',
  accent: '#232A38',
  accentForeground: '#F2F4F7',
  destructive: '#FF4133',
  destructiveForeground: '#0B0E14',
  warning: '#FF9900',
  border: '#252D3C',
  input: '#252D3C',
  chart3: '#2DD4F0',
  chart4: '#B07CEB',
  scrim: 'rgba(5,7,11,0.82)',
};

export const ACCENTS = {
  lime: { label: 'Lime', hex: '#CCFF00' },
  ember: { label: 'Ember', hex: '#FF8A1A' },
  ice: { label: 'Ice', hex: '#22D3EE' },
  magenta: { label: 'Magenta', hex: '#F45BC4' },
  violet: { label: 'Violet', hex: '#A97BFF' },
} as const;
export type AccentKey = keyof typeof ACCENTS;

export const FONTS = {
  display: 'Rajdhani_700Bold',
  heading: 'Rajdhani_600SemiBold',
  headingMed: 'Rajdhani_500Medium',
  body: 'Inter_400Regular',
  bodyMed: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  mono: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
};

const colors = { light: base, dark: base, radius: 4 };
export default colors;
