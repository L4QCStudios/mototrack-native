/** Language and measurement choices are independent of event timezone and region. */
export const LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'nb', name: 'Norwegian', nativeName: 'Norsk bokmål' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'zh-Hans', name: 'Simplified Chinese', nativeName: '简体中文' },
  { code: 'zh-Hant', name: 'Traditional Chinese', nativeName: '繁體中文' },
  { code: 'fil', name: 'Filipino', nativeName: 'Filipino' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
] as const;

export type Language = (typeof LANGUAGES)[number]['code'];
export type LanguagePreference = Language | 'auto';
export type UnitPreference = 'auto' | 'imperial' | 'metric';
const supported = new Set<string>(LANGUAGES.map(x => x.code));
const aliases: Record<string, string> = { iw: 'he', in: 'id', no: 'nb', tl: 'fil' };
export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && supported.has(value);
}
export function resolveLanguage(tags: readonly string[]): Language {
  for (const raw of tags) {
    const tag = raw.replace(/_/g, '-').toLowerCase();
    if (tag === 'zh' || tag.startsWith('zh-')) {
      if (/(?:^|-)hans(?:-|$)/.test(tag)) return 'zh-Hans';
      return /(?:^|-)(hant|tw|hk|mo)(?:-|$)/.test(tag) ? 'zh-Hant' : 'zh-Hans';
    }
    const base = tag.split('-')[0]!;
    const candidate = aliases[base] ?? base;
    if (isLanguage(candidate)) return candidate;
  }
  return 'en';
}
export function direction(language: Language): 'rtl' | 'ltr' {
  return ['ar', 'he', 'fa', 'ur'].includes(language) ? 'rtl' : 'ltr';
}

/** A language override does not imply that the rider moved to another country. */
export function formattingLocale(language: Language, region?: string | null): string {
  return region && /^(?:[a-z]{2}|[0-9]{3})$/i.test(region) ? `${language}-${region.toUpperCase()}` : language;
}
