import type { Language } from './languages';
import { interpolate, type MessageParameters } from './translation';
import { pluralCatalogs } from './catalogs/plurals';

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
export type PluralForms = Readonly<Partial<Record<PluralCategory, string>> & { other: string }>;
export type PluralCatalog = Readonly<Record<string, PluralForms>>;
export type PluralMessageKey = 'rides' | 'riders' | 'members' | 'events' | 'eventsTomorrow';
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

/** Explicit opt-in only. Counts are raw numbers, never parsed from rendered or user text.
 * Missing categories use this language's `other`; missing messages use the complete
 * English message and English rules. Unknown keys and invalid counts fail explicitly.
 */
export function pluralFromCatalog(
  catalog: PluralCatalog, key: string, count: number, locale: string,
  parameters: MessageParameters = {}, fallback: PluralCatalog = pluralCatalogs.en,
): string {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
    throw new RangeError('Plural counts must be finite nonnegative numbers');
  }
  const local = own(catalog, key) ? catalog[key] : undefined;
  const forms = local ?? (own(fallback, key) ? fallback[key] : undefined);
  if (!forms || !own(forms, 'other') || typeof forms.other !== 'string') {
    throw new Error(`Unknown or invalid plural message: ${key}`);
  }
  const category = new Intl.PluralRules(local ? locale : 'en', {
    maximumFractionDigits: 20,
  }).select(count);
  const template = own(forms, category) ? forms[category] ?? forms.other : forms.other;
  // Select on the raw number; format only for display. A caller cannot override count.
  return interpolate(template, {
    ...parameters, count: new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(count),
  });
}

export function translatePlural(
  key: PluralMessageKey, count: number, language: Language,
  parameters: MessageParameters = {}, locale: string = language,
): string {
  return pluralFromCatalog(pluralCatalogs[language], key, count, locale, parameters);
}
