import colors from '@/constants/colors';
import { useSettings } from '@/lib/theme';

/** Tokens with the rider's chosen accent applied to primary. */
export function useColors() {
  const { accentHex } = useSettings();
  return { ...colors.dark, primary: accentHex, tint: accentHex, radius: colors.radius };
}
