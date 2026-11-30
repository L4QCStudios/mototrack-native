import { useSyncExternalStore } from 'react';
import { getLocales } from 'expo-localization';
import {
  direction, formattingLocale, resolveLanguage, translateFromCatalog,
  translatePlural, type PluralMessageKey,
  distanceValue, distanceUnit, speedUnit,
  type Language, type LanguagePreference, type MessageParameters, type UnitPreference, type Units,
} from '@workspace/i18n';
import { parseNumber } from '@workspace/i18n';
import { catalogs } from '@workspace/i18n/catalogs';

type LocaleSnapshot = { language: Language; locale: string; direction: 'ltr' | 'rtl'; units: Units };
export type LocalePreferences = { language: LanguagePreference; units: UnitPreference };
const listeners = new Set<() => void>();
let choices: LocalePreferences = { language: 'auto', units: 'auto' };
function resolve(): LocaleSnapshot {
  const devices = getLocales();
  const phone = devices[0];
  const language = choices.language === 'auto' ? resolveLanguage(devices.map(x => x.languageTag)) : choices.language;
  return {
    language,
    locale: formattingLocale(language, phone?.regionCode),
    direction: direction(language),
    units: choices.units === 'auto' ? (phone?.measurementSystem === 'us' || phone?.measurementSystem === 'uk' ||
      (!phone?.measurementSystem && (!phone?.regionCode || ['US', 'GB', 'LR', 'MM'].includes(phone.regionCode))) ? 'imperial' : 'metric') : choices.units,
  };
}
let snapshot = resolve();
const serverSnapshot: LocaleSnapshot = { language: 'en', locale: 'en-US', direction: 'ltr', units: 'imperial' };
export const getLocaleSnapshot = () => snapshot;
export function subscribeLocale(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function useLocaleSnapshot() { return useSyncExternalStore(subscribeLocale, getLocaleSnapshot, () => serverSnapshot); }
export function configureLocale(preferences: LocalePreferences) {
  choices = preferences;
  const next = resolve();
  if (JSON.stringify(snapshot) === JSON.stringify(next)) return;
  snapshot = next;
  for (const listener of listeners) listener();
}
export function refreshDeviceLocale() { configureLocale(choices); }
export function tr(message: string, parameters: MessageParameters = {}, language = snapshot.language): string {
  if (message == null) return '';
  return translateFromCatalog(catalogs[language] ?? catalogs.en!, message, parameters);
}
export function languageAvailable(language: Language) { return Object.prototype.hasOwnProperty.call(catalogs, language); }
export function trCount(key: PluralMessageKey, count: number, parameters: MessageParameters = {}, current = snapshot): string {
  return translatePlural(key, count, current.language, parameters, current.locale);
}
export function numberInput(value: string): number {
  return value.trim() ? parseNumber(value, snapshot.locale) ?? Number.NaN : 0;
}
export function convertDisplayMeasurement(value: number, unit: string, units: Units): number {
  return unit === 'mi' || unit === 'mph' ? distanceValue(value, units) : value;
}
export function displayMeasurementUnit(unit: string, units: Units): string {
  return unit === 'mi' ? distanceUnit(units) : unit === 'mph' ? speedUnit(units) : unit;
}
