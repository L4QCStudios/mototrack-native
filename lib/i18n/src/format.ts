export const KM_PER_MILE = 1.609344;
export type Units = 'imperial' | 'metric';
export function distanceValue(miles: number, units: Units): number {
  return units === 'metric' ? miles * KM_PER_MILE : miles;
}
export function distanceMiles(value: number, units: Units): number {
  return units === 'metric' ? value / KM_PER_MILE : value;
}
export const speedValue = distanceValue;
export const speedMph = distanceMiles;
export const distanceUnit = (units: Units) => units === 'metric' ? 'km' : 'mi';
export const speedUnit = (units: Units) => units === 'metric' ? 'km/h' : 'mph';
/** Normalize numeric keyboards only; never change names or user-written posts. */
export function normalizeDigits(input: string): string {
  const starts = [0x660, 0x6f0, 0x966, 0x9e6, 0xe50, 0xff10];
  return Array.from(input, char => {
    const point = char.codePointAt(0)!;
    const start = starts.find(value => point >= value && point < value + 10);
    return start === undefined ? char : String(point - start);
  }).join('');
}
export function number(value: number, locale: string, digits = 0): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}
export function distance(miles: number, locale: string, units: Units, digits = 1): string {
  return number(distanceValue(miles, units), locale, digits);
}
/** Calendar-only dates never become instants in the viewer's timezone. */
export function calendarDate(value: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Expected an ISO calendar date');
  const instant = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 10) !== value)
    throw new RangeError('Invalid calendar date');
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' }).format(instant);
}
/** Locale-specific decimal/grouping marks and non-Latin digits; no guessed slash dates. */
export function parseNumber(input: string, locale: string): number | null {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  const group = parts.find(x => x.type === 'group')?.value;
  const decimal = parts.find(x => x.type === 'decimal')?.value ?? '.';
  let value = normalizeDigits(input).trim().replace(/[\u061c\u200e\u200f]/g, '').replace(/\u2212/g, '-');
  value = value.replace(/\u066b/g, decimal).replace(/\u066c/g, group ?? ',');
  for (let i = 0; i <= 9; i++) {
    const digit = new Intl.NumberFormat(locale, { useGrouping: false }).format(i);
    value = value.split(digit).join(String(i));
  }
  if (group && value.includes(group)) {
    const pieces = value.split(decimal);
    if (pieces.length > 2 || pieces[1]?.includes(group)) return null;
    const groups = pieces[0]!.replace(/^[+-]/, '').split(group);
    const example = new Intl.NumberFormat(locale).formatToParts(1234567890).filter(x => x.type === 'integer');
    const last = Array.from(example[example.length - 1]!.value).length;
    const middle = Array.from(example[Math.max(0, example.length - 2)]!.value).length;
    if (groups.at(-1)?.length !== last || !groups[0]?.length || groups[0].length > middle ||
        groups.slice(1, -1).some(x => x.length !== middle)) return null;
    value = value.split(group).join('');
  }
  value = value.split(decimal).join('.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}
