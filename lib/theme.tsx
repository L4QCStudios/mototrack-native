import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Legacy appearance preferences. MotoTrack branding is fixed: these values are
 * still parsed and preserved in `redline.settings` so stored data is never lost,
 * but they no longer influence colors or the logo.
 */
export type AccentKey = 'lime' | 'ember' | 'ice' | 'magenta' | 'violet';
export type IconKey = 'apex' | 'helmet' | 'bolt' | 'wheel';
const ACCENT_KEYS: AccentKey[] = ['lime', 'ember', 'ice', 'magenta', 'violet'];
const ICON_KEYS: IconKey[] = ['apex', 'helmet', 'bolt', 'wheel'];
type Settings = { accent: AccentKey; icon: IconKey };
const KEY = 'redline.settings';
const DEFAULTS: Settings = { accent: 'lime', icon: 'apex' };

export function parseSettings(raw: string | null): Settings {
  if (!raw) return DEFAULTS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      accent: parsed.accent && ACCENT_KEYS.includes(parsed.accent) ? parsed.accent : DEFAULTS.accent,
      icon: parsed.icon && ICON_KEYS.includes(parsed.icon) ? parsed.icon : DEFAULTS.icon,
    };
  } catch { return DEFAULTS; }
}

type Ctx = Settings & { setSettings: (s: Partial<Settings>) => void };
const SettingsContext = createContext<Ctx>({ ...DEFAULTS, setSettings: () => {} });

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setState] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => setState(parseSettings(raw))).catch(() => {});
  }, []);
  const value = useMemo<Ctx>(
    () => ({
      ...settings,
      setSettings: (s) => {
        setState((prev) => {
          const next = { ...prev, ...s };
          AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
          return next;
        });
      },
    }),
    [settings],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
