import { notificationCopy, resolveLanguage, translateFromCatalog, translatePlural } from '@workspace/i18n';
import { catalogs } from '@workspace/i18n/catalogs';

export function notificationText(language: string, message: string, parameters: Record<string, string> = {}): string {
  const key = resolveLanguage([language]);
  return translateFromCatalog(catalogs[key] ?? catalogs.en!, message, parameters);
}
/** Each delivery refers to exactly one event, not an inferred or bundled total. */
export function eventNotificationTitle(language: string, locale: string): string {
  return translatePlural('eventsTomorrow', 1, resolveLanguage([language]), {}, locale);
}
export function garageNotification(kind: 'oil' | 'tire', englishMessage: string, language: string): string {
  const ending = `: recorded mileage reached MotoTrack's ${kind} service preset. Check Garage and your motorcycle's service guidance.`;
  if (!englishMessage.endsWith(ending)) return notificationText(language, englishMessage);
  return notificationText(language, notificationCopy[kind], { bike: englishMessage.slice(0, -ending.length) });
}
