export type LegalDocumentSlug = 'privacy' | 'terms' | 'support';
export const APPLE_EULA_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

/** The shared API owns these public pages. No auth/session/query data is added. */
export function legalDocumentUrl(document: LegalDocumentSlug, origin: string) {
  if (!['privacy', 'terms', 'support'].includes(document)) throw new Error('LEGAL_DOCUMENT_INVALID');
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || base.pathname !== '/')
    throw new Error('LEGAL_ORIGIN_INVALID');
  return new URL('/api/legal/' + document, base).href;
}
