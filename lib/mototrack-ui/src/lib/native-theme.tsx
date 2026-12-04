import tokens from "../generated/tokens";

export const px = (value: string): number => value.endsWith("rem") ? parseFloat(value) * 16 : parseFloat(value);
export const metrics = tokens.foundation;
export const space = Object.fromEntries(Object.entries(metrics.space).map(([key, value]) => [key, px(value)])) as Record<keyof typeof metrics.space, number>;
export const radii = {
  control: px(metrics.radii.control), card: px(metrics.radii.card),
  pill: px(metrics.radii.pill), appIconPercent: px(metrics.radii["app-icon"]),
};
// Registered asset names, not CSS family names. Only source-approved weights.
export const FONTS = {
  display: "SpaceGrotesk_700Bold", heading: "SpaceGrotesk_700Bold", headingMed: "SpaceGrotesk_500Medium",
  body: "Inter_400Regular", bodyMed: "Inter_600SemiBold", bodySemi: "Inter_600SemiBold",
  mono: "JetBrainsMono_500Medium", monoBold: "JetBrainsMono_500Medium",
} as const;
const dark = {
  ...tokens.color.dark,
  text: tokens.color.dark.foreground, tint: tokens.color.dark.primary,
  warning: metrics.brand.warning, success: metrics.brand.success,
  scrim: metrics.brand.asphalt + "D1", radius: radii.control,
};
/** The app remains dark-first; this is not a rider-selectable light theme. */
export const nativeTheme = { dark, light: dark, radius: radii.control } as const;
export default nativeTheme;
