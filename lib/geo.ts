import { Platform } from 'react-native';
import type { GeoPt, Pt } from './types';

const R = 3958.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function normalizeTrace(points: GeoPt[]): Pt[] {
  const pts = (points || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (pts.length < 2) return [];
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of pts) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
  }
  const spanLat = maxLat - minLat || 0.0001;
  const spanLng = maxLng - minLng || 0.0001;
  const step = Math.max(1, Math.floor(pts.length / 220));
  const sampled: GeoPt[] = [];
  for (let i = 0; i < pts.length; i++) {
    // Include both sides of every break even when the display is downsampled.
    if (i % step === 0 || pts[i].breakBefore || pts[i + 1]?.breakBefore) sampled.push(pts[i]);
  }
  if (sampled[sampled.length - 1] !== pts[pts.length - 1]) sampled.push(pts[pts.length - 1]);
  return sampled.map((p) => ({ x: (p.lng - minLng) / spanLng, y: 1 - (p.lat - minLat) / spanLat, ...(p.breakBefore ? { breakBefore: true } : {}) }));
}

export function traceFromName(name: string): Pt[] {
  let seed = 0;
  for (let i = 0; i < name.length; i++) seed += name.charCodeAt(i);
  const out: Pt[] = [];
  for (let i = 0; i <= 25; i++) {
    const wave = Math.sin((i + seed) / 3.1) * 0.16 + Math.sin((i + seed) / 1.7) * 0.08;
    out.push({ x: i / 25, y: Math.min(0.9, Math.max(0.1, 0.5 + wave)) });
  }
  return out;
}

export const pad2 = (n: number) => String(n).padStart(2, '0');
export function clock(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
}
export function duration(min?: number) {
  const m = Math.round(min ?? 0);
  const h = Math.floor(m / 60);
  return h > 0 ? h + 'h ' + (m % 60) + 'm' : (m % 60) + 'm';
}
export const fmtNum = (n: number, d = 0, locale = 'en-US') =>
  new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);

function utc(d?: string) {
  if (!d) return new Date();
  return new Date(d.length === 10 ? d + 'T00:00:00Z' : d);
}
const displayDate = (date: Date, locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' }).format(date);
export const shortDate = (d?: string, locale = 'en-US') => displayDate(utc(d), locale, { month: 'short', day: 'numeric' });
export const longDate = (d?: string, locale = 'en-US') => displayDate(utc(d), locale, { month: 'long', day: 'numeric', year: 'numeric' });
export const eventDate = (d?: string, locale = 'en-US') => displayDate(utc(d), locale, { weekday: 'short', month: 'short', day: 'numeric' });
export const monthLabel = (key: string, locale = 'en-US') => displayDate(utc(`${key}-01`), locale, { month: 'long', year: 'numeric' });
export const monthShort = (key: string, locale = 'en-US') => displayDate(utc(`${key}-01`), locale, { month: 'short' }).toLocaleUpperCase(locale);
export const todayISO = () => new Date().toISOString().slice(0, 10);
export const daysAgoISO = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
export function lastMonths(n: number) {
  const now = new Date();
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1));
  }
  return out;
}

export function extractCode(value: string) {
  const v = (value || '').trim();
  try {
    if (/^https?:\/\//i.test(v)) {
      const m = v.match(/[?&]code=([^&#]+)/i);
      if (m) return decodeURIComponent(m[1]).toUpperCase();
    }
  } catch {}
  const m = v.match(/RDL-[A-Z0-9]{4}/i);
  return (m ? m[0] : v).toUpperCase();
}

export function shareLink(code: string) {
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  return (domain ? 'https://' + domain : 'redline:/') + '/riders/add?code=' + encodeURIComponent(code);
}
export function qrUrl(data: string, size: number, color: string) {
  return 'https://api.qrserver.com/v1/create-qr-code/?size=' + size + 'x' + size + '&margin=0&bgcolor=0B0E14&color=' +
    color.replace('#', '') + '&data=' + encodeURIComponent(data);
}
export const initials = (name?: string) =>
  (name || 'R').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'R';

/** Uploads come back as relative /api/redline/media/{id}; prefix the API host for native rendering. */
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const REVIEW_PHOTO_PATH = new RegExp('^/api/redline/moderation/content/(' + UUID + ')/photo/(' + UUID + ')$');
const MEDIA_PATH = /^\/?api\/redline\/media\/([A-Za-z0-9_-]{1,128})$/;
const MEDIA_ABS = /^https?:\/\/[^/?#]+(\/api\/redline\/media\/[A-Za-z0-9_-]{1,128})$/i;
/** Canonical internal media path, or null. Old absolute hosts are reduced to the path only. */
export function internalMediaPath(u?: string | null): string | null {
  if (!u) return null;
  const rel = u.match(MEDIA_PATH);
  if (rel) return '/api/redline/media/' + rel[1];
  // Moderation review photos: relative same-origin path only, never an absolute or foreign host.
  const review = u.match(REVIEW_PHOTO_PATH);
  if (review) return '/api/redline/moderation/content/' + review[1] + '/photo/' + review[2];
  const abs = u.match(MEDIA_ABS);
  return abs ? abs[1]! : null;
}
export function mediaUrl(u?: string | null) {
  if (!u) return undefined;
  const internal = internalMediaPath(u);
  if (internal) {
    if (Platform.OS === 'web') return internal;
    const host = process.env.EXPO_PUBLIC_DOMAIN;
    return host ? 'https://' + host + internal : undefined;
  }
  if (/^(https?:|data:|file:|blob:)/i.test(u)) return u;
  // Web is served same-origin with the API proxy, so keep relative paths for cookie auth.
  if (Platform.OS === 'web') return u.startsWith('/') ? u : '/' + u;
  const d = process.env.EXPO_PUBLIC_DOMAIN;
  return d ? 'https://' + d + (u.startsWith('/') ? u : '/' + u) : u;
}
/** True for uploads served by our protected media endpoint. */
export function isInternalMedia(u?: string | null) {
  return internalMediaPath(u) !== null;
}
export const isDemo = (r?: { id?: string; created_by_id?: string } | null) =>
  !!r && ((r.id ?? '').startsWith('demo-') || (r.created_by_id ?? '').startsWith('demo-'));
