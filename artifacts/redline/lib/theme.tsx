import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ACCENTS, AccentKey } from '@/constants/colors';

export type IconKey = 'apex' | 'helmet' | 'bolt' | 'wheel';
export const ICONS: { key: IconKey; label: string }[] = [
  { key: 'apex', label: 'Apex' },
  { key: 'helmet', label: 'Helmet' },
  { key: 'bolt', label: 'Bolt' },
  { key: 'wheel', label: 'Wheel' },
];
type Settings = { accent: AccentKey; icon: IconKey };
const KEY = 'redline.settings';
const DEFAULTS: Settings = { accent: 'lime', icon: 'apex' };

type Ctx = Settings & { accentHex: string; setSettings: (s: Partial<Settings>) => void };
const SettingsContext = createContext<Ctx>({ ...DEFAULTS, accentHex: ACCENTS.lime.hex, setSettings: () => {} });

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setState] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<Settings>;
        setState({
          accent: parsed.accent && parsed.accent in ACCENTS ? parsed.accent : 'lime',
          icon: parsed.icon ?? 'apex',
        });
      })
      .catch(() => {});
  }, []);
  const value = useMemo<Ctx>(
    () => ({
      ...settings,
      accentHex: ACCENTS[settings.accent].hex,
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
