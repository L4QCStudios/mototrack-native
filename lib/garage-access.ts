type BikeIdentity = { id: string; is_primary?: boolean; created_date?: string; locked?: boolean };

/** Mirror the server's stable primary/oldest selection for cached expiry screens.
 * The server remains authoritative for every read and mutation.
 */
export function usableGarageBikes<T extends BikeIdentity>(bikes: T[], isPro: boolean): T[] {
  const available = bikes.filter(b => !b.locked);
  if (isPro) return available;
  // Prefer the server's free slot, including timestamp precision that may be
  // lost when PostgreSQL timestamps become JavaScript dates.
  if (bikes.every(b => typeof b.locked === 'boolean') && available.length <= 1) return available;
  // Rank all identities before filtering: an already-locked extra must not
  // silently take a slot while an authoritative refresh is pending.
  const first = [...bikes].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary)
    || (Date.parse(a.created_date ?? '') || 0) - (Date.parse(b.created_date ?? '') || 0)
    || a.id.localeCompare(b.id))[0];
  return first && !first.locked ? [first] : [];
}
