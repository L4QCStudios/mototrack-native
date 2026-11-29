import { useAuth } from '@clerk/expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { getGetAccountPreferencesQueryKey, useGetAccountPreferences, useUpdateAccountPreferences } from '@workspace/api-client-react';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { isLanguage, normalizeDigits } from '@workspace/i18n';
import { configureLocale, convertDisplayMeasurement, displayMeasurementUnit, refreshDeviceLocale, tr, useLocaleSnapshot, type LocalePreferences } from './runtime';
import { NativeLocalizationProvider } from '@workspace/mototrack-ui/components/native/localization';
import { getLocales } from 'expo-localization';

const automatic: LocalePreferences = { language: 'auto', units: 'auto' };
const guestKey = 'mototrack.guest-language.v1';
type Settings = { preferences: LocalePreferences; busy: boolean; error: string | null; save: (value: LocalePreferences) => Promise<void> };
const Context = createContext<Settings | null>(null);
export function LocalizationProvider({ children }: { children: React.ReactNode }) {
  const { userId } = useAuth();
  const currentOwner = useRef(userId);
  currentOwner.current = userId;
  const snapshot = useLocaleSnapshot();
  const qc = useQueryClient();
  const queryKey = [...getGetAccountPreferencesQueryKey(), userId ?? 'guest'];
  const query = useGetAccountPreferences({ query: { queryKey, enabled: !!userId, retry: 1,
    refetchOnWindowFocus: 'always', refetchOnReconnect: 'always' },
    request: { headers: { 'Accept-Language': getLocales()[0]?.languageTag ?? 'en-US' } } });
  const mutation = useUpdateAccountPreferences();
  const [guest, setGuest] = useState<LocalePreferences>(automatic);
  const [guestLoaded, setGuestLoaded] = useState(false);
  const [cachedAccount, setCachedAccount] = useState<{ owner: string; preferences: LocalePreferences } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preferences = userId ? query.data?.owner_id === userId ? query.data :
    cachedAccount?.owner === userId ? cachedAccount.preferences : automatic : guest;
  useEffect(() => {
    const owner = userId;
    if (!owner) return;
    let alive = true;
    AsyncStorage.getItem(`mototrack.account-language.v1:${owner}`).then(raw => {
      if (!alive || !raw || currentOwner.current !== owner) return;
      const parsed = JSON.parse(raw) as LocalePreferences;
      if ((parsed.language === 'auto' || isLanguage(parsed.language)) && ['auto', 'metric', 'imperial'].includes(parsed.units))
        setCachedAccount({ owner, preferences: parsed });
    }).catch(() => { if (alive && currentOwner.current === owner) setError('Could not load the offline language preference.'); });
    return () => { alive = false; };
  }, [userId]);
  useEffect(() => {
    const saved = query.data;
    if (!userId || saved?.owner_id !== userId) return;
    const owner = userId;
    void AsyncStorage.setItem(`mototrack.account-language.v1:${owner}`, JSON.stringify({ language: saved.language, units: saved.units }))
      .catch(() => { if (currentOwner.current === owner) setError('Your account choice is saved, but this phone could not cache it for offline use.'); });
  }, [userId, query.data]);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(guestKey).then(raw => {
      if (!alive || !raw) return;
      const parsed = JSON.parse(raw) as LocalePreferences;
      // Only allow values previously written by this version; API validates accounts.
      if ((parsed.language === 'auto' || isLanguage(parsed.language)) &&
          ['auto', 'metric', 'imperial'].includes(parsed.units)) setGuest(parsed);
    }).catch(() => { if (alive) setError('Could not load this device’s language preference.'); })
      .finally(() => { if (alive) setGuestLoaded(true); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    configureLocale(preferences);
  }, [preferences.language, preferences.units, userId]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refreshDeviceLocale(); });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = snapshot.locale;
    document.documentElement.dir = snapshot.direction;
  }, [snapshot.locale, snapshot.direction]);
  const save = useCallback(async (value: LocalePreferences) => {
    const owner = userId;
    setError(null);
    try {
      if (!owner) {
        await AsyncStorage.setItem(guestKey, JSON.stringify(value));
        if (!currentOwner.current) { setGuest(value); configureLocale(value); }
      } else {
        if (!onlineManager.isOnline()) { setError('Connect to the internet to save this account preference.'); return; }
        const result = await mutation.mutateAsync({ data: { owner_id: owner, ...value } });
        if (currentOwner.current !== owner || result.owner_id !== owner) return;
        qc.setQueryData([...getGetAccountPreferencesQueryKey(), owner], result);
        configureLocale(result);
      }
    } catch {
      if (currentOwner.current === owner) setError('Could not save your language and units. Check your connection and retry.');
    }
  }, [userId, mutation.mutateAsync, qc]);
  const value = useMemo(() => ({ preferences, busy: mutation.isPending || (!!userId && query.isPending && !query.isPaused) || (!userId && !guestLoaded), error: error ?? (query.isError ? 'Could not load your account language settings. Retry when connected.' : null), save }), [preferences, mutation.isPending, userId, query.isPending, query.isPaused, query.isError, guestLoaded, error, save]);
  const nativeValue = useMemo(() => ({
    language: snapshot.language, direction: snapshot.direction,
    normalizeNumberInput: normalizeDigits,
    translate: (message: string, parameters = {}) => tr(message, parameters, snapshot.language),
    measurement: (value: number, unit: string) => ({
      value: convertDisplayMeasurement(value, unit, snapshot.units), unit: displayMeasurementUnit(unit, snapshot.units),
    }),
  }), [snapshot.language, snapshot.direction, snapshot.units]);
  return <Context.Provider value={value}><NativeLocalizationProvider value={nativeValue}>{children}</NativeLocalizationProvider></Context.Provider>;
}
export function useLocalization() {
  const settings = useContext(Context);
  if (!settings) throw new Error('LocalizationProvider is required.');
  return settings;
}
