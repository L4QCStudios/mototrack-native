export type StatsMode = 'month' | 'season';
export type DatedRide = { ride_date?: string; created_date?: string };

/** Seasons use calendar months; December belongs to the following winter. */
export function statPeriod(ride: DatedRide, mode: StatsMode): string {
  const month = (ride.ride_date || ride.created_date || '').slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return '';
  if (mode === 'month') return month;
  const year = Number(month.slice(0, 4)), m = Number(month.slice(5));
  return m < 3 ? `${year - 1}-12` : `${year}-${String(m >= 12 ? 12 : m >= 9 ? 9 : m >= 6 ? 6 : 3).padStart(2, '0')}`;
}

export function statPeriodLabel(key: string, mode: StatsMode, short = false, locale = 'en-US', translateSeason: (name: string) => string = name => name): string {
  const year = Number(key.slice(0, 4)), month = Number(key.slice(5));
  if (mode === 'month') return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale, { month: short ? 'short' : 'long', year: short ? '2-digit' : 'numeric', timeZone: 'UTC', calendar: 'gregory' });
  const name = month === 12 ? 'Winter' : month === 9 ? 'Fall' : month === 6 ? 'Summer' : 'Spring';
  const label = translateSeason(name);
  return `${label} ${month === 12 && !short ? `${year}–${String(year + 1).slice(-2)}` : short ? String(year).slice(-2) : year}`;
}

export function statPeriods(rides: DatedRide[], mode: StatsMode, now = new Date()): string[] {
  const keys = new Set(rides.map(r => statPeriod(r, mode)).filter(Boolean));
  for (let i = 0; i < (mode === 'month' ? 6 : 4); i++) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i * (mode === 'month' ? 1 : 3), 1));
    keys.add(statPeriod({ ride_date: date.toISOString() }, mode));
  }
  return [...keys].sort().reverse();
}
