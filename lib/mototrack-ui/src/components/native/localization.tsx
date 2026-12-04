import React, { createContext, useContext } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

type NativeLocalization = { language: string; direction: 'ltr' | 'rtl'; translate: (message: string, parameters?: Readonly<Record<string, string | number>>) => string;
  measurement?: (value: number, unit: string) => { value: number; unit: string };
  normalizeNumberInput?: (text: string) => string };
const fallback: NativeLocalization = { language: 'en', direction: 'ltr',
  translate: (message, parameters = {}) => message.replace(/\{(\w+)\}/g, (token, key: string) => String(parameters[key] ?? token)) };
const Context = createContext<NativeLocalization>(fallback);
/** Optional consumer-supplied localization; the design system stays self-contained. */
export const NativeLocalizationProvider = Context.Provider;
export const useNativeLocalization = () => useContext(Context);
/** System fallback supplies shaping/glyphs the Latin brand fonts do not contain. */
export function useScriptStyle(style?: StyleProp<TextStyle>, text?: unknown): TextStyle {
  const { language, direction } = useNativeLocalization();
  if (['ar', 'he', 'fa', 'hi', 'bn', 'ur', 'th', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'el', 'ru', 'uk'].includes(language) ||
      (typeof text === 'string' && /[\u0370-\u052f\u0590-\u06ff\u0900-\u09ff\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text))) {
    const current = StyleSheet.flatten(style);
    const family = current?.fontFamily ?? '';
    return {
      writingDirection: direction, fontFamily: undefined,
      fontWeight: /600|SemiBold/.test(family) ? '600' : /700|Bold/.test(family) ? '700' : /500|Medium/.test(family) ? '500' : '400',
      // Nonzero tracking can break connected script shaping.
      letterSpacing: 0,
    };
  }
  return { writingDirection: direction };
}
