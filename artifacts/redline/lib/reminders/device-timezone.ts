/** OS timezone, refreshed on foreground/network/phase registration. No GPS watch. */
export function deviceTimezone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; }
  catch { return null; }
}
