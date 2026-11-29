/**
 * Pure SVG construction for MotoTrack ride overlays.
 * No I/O, no background fill, no external assets. Colours come from the shared
 * MotoTrack design-system tokens; fonts are the server-embedded
 * 'Space Grotesk' (bold) and 'JetBrains Mono' (medium).
 *
 * Forms:
 *  - strip: a wide lower-third band. Logo mark, optional title + date, stats laid
 *    out as "gauge readouts" over a tachometer tick rail that ends in an orange
 *    redline segment. Optional route sits at the right end.
 *  - stamp: a square "tank badge". Optional route large in the top field, a
 *    redline tick rail, then stats in a 1-2 column readout grid and the logo mark
 *    signing off the corner.
 */
import { tokens } from '@workspace/mototrack-ui/tokens';

export type OverlayArtModel = {
  title: string;
  date: string;
  stats: Array<{ label: string; value: string; unit: string }>;
  route: Array<{ x: number; y: number; breakBefore?: boolean }>;
};
export type OverlayArtOptions = { layout: 'strip' | 'stamp' | 'card'; ink: 'light' | 'dark'; include_route: boolean; include_title: boolean };

export type OverlayPromotion = { url: string | null; qrSvg: string | null };

const B = tokens.foundation.brand;
const DISPLAY = 'Space Grotesk';
const MONO = 'JetBrains Mono';
const MAX_EDGE = 1920;

type Ink = { text: string; soft: string; accent: string; route: string; halo: string };
function inkFor(ink: OverlayArtOptions['ink']): Ink {
  return ink === 'light'
    ? { text: B.chalk, soft: B.muted, accent: B.orange, route: B.teal, halo: B.asphalt }
    : { text: B.asphalt, soft: B.border, accent: B['orange-dark'], route: B['orange-dark'], halo: B.chalk };
}

export function escapeXml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}

/** Strip control chars, collapse whitespace. */
function clean(v: unknown): string {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Conservative glyph-width estimates (em). Mono is exact at 0.6. */
const EM = { display: 0.62, mono: 0.6 } as const;

function fitChars(maxWidth: number, size: number, face: keyof typeof EM) {
  return Math.max(1, Math.floor(maxWidth / (size * EM[face])));
}
function truncate(v: string, max: number): string {
  const chars = Array.from(v);
  if (chars.length <= max) return v;
  if (max <= 3) return chars.slice(0, max).join('');
  return chars.slice(0, max - 3).join('').trimEnd() + '...';
}
/** Font size that fits `text` in width, between min and max; text truncated at min. */
function fitText(text: string, maxWidth: number, maxSize: number, minSize: number, face: keyof typeof EM) {
  const len = Math.max(1, Array.from(text).length);
  const size = Math.max(minSize, Math.min(maxSize, Math.floor(maxWidth / (len * EM[face]))));
  return { size, text: truncate(text, fitChars(maxWidth, size, face)) };
}
/** Wrap into at most `lines` lines; last line truncated. */
function wrap(text: string, maxChars: number, lines: number): string[] {
  const words = text.split(' ');
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = cur ? cur + ' ' + w : w;
    if (Array.from(next).length <= maxChars) { cur = next; continue; }
    if (cur) out.push(cur); else { out.push(truncate(w, maxChars)); cur = ''; continue; }
    cur = w;
    if (out.length === lines - 1) { cur = words.slice(i).join(' '); break; }
  }
  if (cur) out.push(cur);
  const res = out.slice(0, lines);
  if (res.length) res[res.length - 1] = truncate(res[res.length - 1]!, maxChars);
  return res;
}

const n = (v: number) => (Math.round(v * 10) / 10).toString();

function text(x: number, y: number, s: string, o: { size: number; face: 'display' | 'mono'; fill: string; halo: string; anchor?: 'start' | 'middle' | 'end'; spacing?: number }) {
  const fam = o.face === 'display' ? DISPLAY : MONO;
  const weight = o.face === 'display' ? 700 : 500;
  const halo = Math.max(2, Math.round(o.size * 0.08));
  return `<text x="${n(x)}" y="${n(y)}" font-family="${fam}" font-weight="${weight}" font-size="${o.size}"${o.spacing ? ` letter-spacing="${o.spacing}"` : ''} text-anchor="${o.anchor ?? 'start'}" fill="${o.fill}" stroke="${o.halo}" stroke-opacity="0.35" stroke-width="${halo}" stroke-linejoin="round" paint-order="stroke">${escapeXml(s)}</text>`;
}

/** MotoTrack logo mark (viewBox 0 0 60 60): M-polyline + dot. Scaled to `size` px. */
function logoMark(x: number, y: number, size: number, ink: Ink) {
  const k = size / 60;
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${k.toFixed(4)})"><polyline points="10,52 10,12 30,36 50,12 50,40" fill="none" stroke="${ink.accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="53" r="6" fill="${ink.text}"/></g>`;
}

/** Readable MotoTrack wordmark (display face, accent on "Track"). */
function wordmark(x: number, y: number, size: number, ink: Ink, anchor: 'start' | 'end') {
  const fam = DISPLAY;
  const halo = Math.max(2, Math.round(size * 0.08));
  return `<text x="${n(x)}" y="${n(y)}" font-family="${fam}" font-weight="700" font-size="${size}" letter-spacing="1" text-anchor="${anchor}" stroke="${ink.halo}" stroke-opacity="0.35" stroke-width="${halo}" stroke-linejoin="round" paint-order="stroke"><tspan fill="${ink.text}">Moto</tspan><tspan fill="${ink.accent}">Track</tspan></text>`;
}

/** Tachometer rail: evenly spaced ticks, last ~22% drawn as an orange redline. */
function tickRail(x: number, y: number, w: number, ink: Ink, ticks: number, h: number) {
  const parts: string[] = [];
  const red = x + w * 0.78;
  parts.push(`<line x1="${n(x)}" y1="${n(y)}" x2="${n(red)}" y2="${n(y)}" stroke="${ink.soft}" stroke-width="${n(h * 0.18)}" stroke-linecap="round"/>`);
  parts.push(`<line x1="${n(red)}" y1="${n(y)}" x2="${n(x + w)}" y2="${n(y)}" stroke="${ink.accent}" stroke-width="${n(h * 0.36)}" stroke-linecap="round"/>`);
  for (let i = 0; i <= ticks; i++) {
    const tx = x + (w * i) / ticks;
    const major = i % 2 === 0;
    const col = tx >= red ? ink.accent : ink.soft;
    parts.push(`<line x1="${n(tx)}" y1="${n(y - (major ? h : h * 0.55))}" x2="${n(tx)}" y2="${n(y)}" stroke="${col}" stroke-width="${n(h * 0.18)}" stroke-linecap="round"/>`);
  }
  return parts.join('');
}

/** Route path fitted into a box, preserving aspect. Gaps (breakBefore) start new subpaths. */
function routePath(route: OverlayArtModel['route'], bx: number, by: number, bw: number, bh: number): string | null {
  const pts = route.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => ({ x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)), b: !!p.breakBefore }));
  if (pts.length < 2) return null;
  let minX = 1, maxX = 0, minY = 1, maxY = 0;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const scale = Math.min(bw, bh) / span;
  const ox = bx + (bw - (maxX - minX) * scale) / 2;
  const oy = by + (bh - (maxY - minY) * scale) / 2;
  const segs: string[] = [];
  let cur: string[] = [];
  const flush = () => { if (cur.length >= 2) segs.push('M' + cur.join('L')); cur = []; };
  pts.forEach((p, i) => {
    if (i > 0 && p.b) flush();
    cur.push(`${n(ox + (p.x - minX) * scale)} ${n(oy + (p.y - minY) * scale)}`);
  });
  flush();
  return segs.length ? segs.join(' ') : null;
}
function routeSvg(d: string, ink: Ink, width: number) {
  return `<path d="${d}" fill="none" stroke="${ink.halo}" stroke-opacity="0.35" stroke-width="${n(width * 2.2)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${ink.route}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

type Stat = { label: string; value: string; unit: string };
function normStats(model: OverlayArtModel): Stat[] {
  const s = (Array.isArray(model.stats) ? model.stats : []).slice(0, 4).map((x) => ({
    label: clean(x?.label).toUpperCase() || 'STAT',
    value: clean(x?.value) || '--',
    unit: clean(x?.unit).toUpperCase(),
  }));
  return s.length ? s : [{ label: 'RIDE', value: '--', unit: '' }];
}

/** One readout: small label, big mono value, unit trailing. Bounded to w. */
function readout(x: number, y: number, w: number, st: Stat, size: number, ink: Ink) {
  const labelSize = Math.round(size * 0.34);
  const unitSize = Math.round(size * 0.36);
  const unitW = st.unit ? Math.min(w * 0.35, (Array.from(st.unit).length + 0.6) * unitSize * EM.mono) : 0;
  const unit = st.unit ? truncate(st.unit, fitChars(unitW, unitSize, 'mono')) : '';
  const v = fitText(st.value, w - unitW, size, Math.round(size * 0.45), 'mono');
  const valueW = Array.from(v.text).length * v.size * EM.mono;
  const label = truncate(st.label, fitChars(w, labelSize, 'mono'));
  return [
    text(x, y - size * 1.05, label, { size: labelSize, face: 'mono', fill: ink.soft, halo: ink.halo, spacing: 2 }),
    text(x, y, v.text, { size: v.size, face: 'mono', fill: ink.text, halo: ink.halo }),
    unit ? text(x + valueW + unitSize * 0.3, y, unit, { size: unitSize, face: 'mono', fill: ink.accent, halo: ink.halo }) : '',
  ].join('');
}

function buildStrip(model: OverlayArtModel, o: OverlayArtOptions, ink: Ink) {
  const W = 1600, H = 400, PAD = 48;
  const stats = normStats(model);
  const parts: string[] = [];
  const markSize = 96;
  // Brand column: M icon above the wordmark, kept left of the stats column.
  parts.push(logoMark(PAD, H - PAD - markSize - 40, markSize, ink));
  parts.push(wordmark(PAD, H - PAD, 22, ink, 'start'));
  const left = PAD + markSize + 40;
  let right = W - PAD;
  let routeIncluded = false;
  if (o.include_route) {
    const box = 260;
    const d = routePath(model.route, W - PAD - box, H - PAD - box - 8, box, box);
    if (d) { parts.push(routeSvg(d, ink, 9)); routeIncluded = true; right = W - PAD - box - 48; }
  }
  const width = right - left;
  const railY = H - PAD;
  parts.push(tickRail(left, railY, width, ink, 24, 20));
  // Stats as gauge readouts above the rail.
  const gap = 32;
  const colW = (width - gap * (stats.length - 1)) / stats.length;
  const valueSize = Math.min(96, Math.floor(colW / (6 * EM.mono)));
  stats.forEach((st, i) => parts.push(readout(left + i * (colW + gap), railY - 44, colW, st, valueSize, ink)));
  // Title + date above the stats.
  const topY = railY - 44 - valueSize * 1.05 - 52;
  const date = truncate(clean(model.date).toUpperCase(), fitChars(width, 22, 'mono'));
  if (o.include_title) {
    const t = fitText(clean(model.title) || 'Ride', width, 56, 32, 'display');
    parts.push(text(left, topY, t.text, { size: t.size, face: 'display', fill: ink.text, halo: ink.halo }));
    if (date) parts.push(text(left, topY - t.size - 14, date, { size: 22, face: 'mono', fill: ink.soft, halo: ink.halo, spacing: 3 }));
  }
  return { W, H, body: parts.join(''), routeIncluded };
}

function buildStamp(model: OverlayArtModel, o: OverlayArtOptions, ink: Ink) {
  const W = 1080, H = 1080, PAD = 72;
  const stats = normStats(model);
  const parts: string[] = [];
  const inner = W - PAD * 2;
  // Corner brackets frame the stamp without filling it.
  const c = 56, sw = 8;
  for (const [x, y, dx, dy] of [[PAD, PAD, 1, 1], [W - PAD, PAD, -1, 1], [PAD, H - PAD, 1, -1], [W - PAD, H - PAD, -1, -1]] as const) {
    parts.push(`<path d="M${x} ${y + dy * c}L${x} ${y}L${x + dx * c} ${y}" fill="none" stroke="${ink.soft}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  let y = PAD + 40;
  // Brand block (top-right): M icon over the wordmark. Title/date stay left of it.
  const markSize = 84, brandW = 180;
  const brandBottom = PAD + 32 + markSize + 44;
  parts.push(logoMark(W - PAD - 40 - markSize, PAD + 32, markSize, ink));
  parts.push(wordmark(W - PAD - 40, PAD + 32 + markSize + 34, 24, ink, 'end'));
  const textW = inner - 80 - brandW;
  const date = o.include_title ? truncate(clean(model.date).toUpperCase(), fitChars(textW, 26, 'mono')) : '';
  if (date) { parts.push(text(PAD + 40, y + 26, date, { size: 26, face: 'mono', fill: ink.soft, halo: ink.halo, spacing: 3 })); y += 50; }
  if (o.include_title) {
    const maxW = textW;
    const t = clean(model.title) || 'Ride';
    const size = Array.from(t).length > 22 ? 56 : 72;
    const lines = wrap(t, fitChars(maxW, size, 'display'), 2);
    lines.forEach((ln) => { y += size * 1.1; parts.push(text(PAD + 40, y, ln, { size, face: 'display', fill: ink.text, halo: ink.halo })); });
    y += 24;
  }
  const rows = stats.length <= 2 ? 1 : 2;
  const cols = stats.length === 1 ? 1 : 2;
  const rowH = 170;
  const statsTop = H - PAD - 40 - rows * rowH;
  const railY = statsTop - 40;
  let routeIncluded = false;
  y = Math.max(y, brandBottom);
  if (o.include_route) {
    const top = y + 24, bottom = railY - 48;
    if (bottom - top > 120) {
      const d = routePath(model.route, PAD + 40, top, inner - 80, bottom - top);
      if (d) { parts.push(routeSvg(d, ink, 12)); routeIncluded = true; }
    }
  }
  parts.push(tickRail(PAD + 40, railY, inner - 80, ink, 20, 24));
  const gap = 40;
  const colW = (inner - 80 - gap * (cols - 1)) / cols;
  const valueSize = cols === 1 ? 120 : Math.min(96, Math.floor(colW / (6 * EM.mono)));
  stats.forEach((st, i) => {
    const r = Math.floor(i / cols), col = i % cols;
    parts.push(readout(PAD + 40 + col * (colW + gap), statsTop + (r + 1) * rowH - 20, colW, st, valueSize, ink));
  });
  return { W, H, body: parts.join(''), routeIncluded };
}

/** Hard-wrap a URL (no spaces) into lines of maxChars, never truncating. */
function wrapUrl(url: string, maxChars: number): string[] {
  const chars = Array.from(url);
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += maxChars) out.push(chars.slice(i, i + maxChars).join(''));
  return out;
}

/**
 * card: opaque 1080x1350 portrait share image. Asphalt ground, brand header,
 * a bold orange "tank panel" carrying title/date and the route in asphalt,
 * stats as readouts over a redline rail, and a garage footer that either
 * invites a download (real URL + QR) or simply signs off with the brand.
 */
function buildCard(model: OverlayArtModel, o: OverlayArtOptions, promo: OverlayPromotion | undefined) {
  const W = 1080, H = 1350, PAD = 64;
  const ink = inkFor('light');
  const onOrange: Ink = { text: B.asphalt, soft: B.garage, accent: B.asphalt, route: B.asphalt, halo: B.orange };
  const stats = normStats(model);
  const inner = W - PAD * 2;
  const parts: string[] = [`<rect width="${W}" height="${H}" fill="${B.asphalt}"/>`];
  // Header: approved mark + wordmark.
  parts.push(logoMark(PAD, PAD - 8, 72, ink));
  parts.push(wordmark(PAD + 92, PAD + 50, 44, ink, 'start'));
  // Footer geometry first so the middle can flex.
  const url = promo?.url ? clean(promo.url) : '';
  if (url.length > 200) throw new Error('App download URL is too long for a share card.');
  const qr = url && promo?.qrSvg ? promo.qrSvg : null;
  const footH = url ? 300 : 120;
  const footY = H - PAD - footH;
  // Stats block above the footer.
  const rows = stats.length <= 2 ? 1 : 2, cols = stats.length === 1 ? 1 : 2;
  const rowH = 150, gap = 40;
  const statsTop = footY - 40 - rows * rowH;
  const railY = statsTop - 24;
  // Orange panel.
  const panelY = PAD + 104, panelB = railY - 48;
  parts.push(`<rect x="${PAD}" y="${panelY}" width="${inner}" height="${panelB - panelY}" rx="20" fill="${B.orange}"/>`);
  let y = panelY + 40;
  const tw = inner - 96;
  if (o.include_title) {
    const date = truncate(clean(model.date).toUpperCase(), fitChars(tw, 26, 'mono'));
    if (date) { parts.push(text(PAD + 48, y + 26, date, { size: 26, face: 'mono', fill: onOrange.soft, halo: onOrange.halo, spacing: 3 })); y += 44; }
    const t = clean(model.title) || 'Ride';
    const size = Array.from(t).length > 20 ? 50 : 64;
    for (const ln of wrap(t, fitChars(tw, size, 'display'), 2)) { y += size * 1.1; parts.push(text(PAD + 48, y, ln, { size, face: 'display', fill: onOrange.text, halo: onOrange.halo })); }
    y += 24;
  }
  let routeIncluded = false;
  if (o.include_route) {
    const top = y + 16, bottom = panelB - 48;
    if (bottom - top > 120) {
      const d = routePath(model.route, PAD + 48, top, tw, bottom - top);
      if (d) { parts.push(routeSvg(d, onOrange, 14)); routeIncluded = true; }
    }
  }
  if (!routeIncluded) {
    // Quiet panel fill: oversized mark, kept tone-on-tone.
    const sz = Math.min(tw, panelB - y - 48);
    if (sz > 120) parts.push(`<g opacity="0.18">${logoMark(PAD + (inner - sz) / 2, y + (panelB - y - sz) / 2, sz, onOrange)}</g>`);
  }
  parts.push(tickRail(PAD, railY, inner, ink, 24, 22));
  const colW = (inner - gap * (cols - 1)) / cols;
  const valueSize = cols === 1 ? 112 : Math.min(88, Math.floor(colW / (6 * EM.mono)));
  stats.forEach((st, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    parts.push(readout(PAD + c * (colW + gap), statsTop + (r + 1) * rowH - 16, colW, st, valueSize, ink));
  });
  // Footer.
  parts.push(`<rect x="${PAD}" y="${footY}" width="${inner}" height="${footH}" rx="20" fill="${B.garage}" stroke="${B.border}" stroke-width="2"/>`);
  if (url) {
    const qs = footH - 48;
    let tx = PAD + 40;
    if (qr) {
      const qx = PAD + inner - 24 - qs, qy = footY + 24;
      parts.push(`<rect x="${qx}" y="${qy}" width="${qs}" height="${qs}" rx="12" fill="${B.chalk}"/><g transform="translate(${qx} ${qy}) scale(${qs})">${qr}</g>`);
    }
    const textW = inner - 80 - (qr ? qs + 24 : 0);
    parts.push(text(tx, footY + 76, 'Get MotoTrack', { size: 48, face: 'display', fill: ink.text, halo: ink.halo }));
    parts.push(text(tx, footY + 116, 'Record the rides you are proud of', { size: 24, face: 'mono', fill: ink.soft, halo: ink.halo }));
    const lines = wrapUrl(url, fitChars(textW, 22, 'mono'));
    const size = lines.length > 4 ? Math.max(14, Math.floor(textW / (Math.ceil(Array.from(url).length / 4) * EM.mono))) : 22;
    const finalLines = wrapUrl(url, fitChars(textW, size, 'mono'));
    finalLines.forEach((ln, i) => parts.push(text(tx, footY + 164 + i * size * 1.35, ln, { size, face: 'mono', fill: B.teal, halo: ink.halo })));
  } else {
    parts.push(text(PAD + 40, footY + 72, 'Ridden and recorded with MotoTrack', { size: 30, face: 'display', fill: ink.text, halo: ink.halo }));
  }
  return { W, H, body: parts.join(''), routeIncluded };
}

export function buildOverlaySvg(model: OverlayArtModel, options: OverlayArtOptions, promotion?: OverlayPromotion): { svg: string; width: number; height: number; route_included: boolean } {
  const ink = inkFor(options.ink === 'dark' ? 'dark' : 'light');
  const r = options.layout === 'card' ? buildCard(model, options, promotion) : options.layout === 'stamp' ? buildStamp(model, options, ink) : buildStrip(model, options, ink);
  const width = Math.min(MAX_EDGE, r.W), height = Math.min(MAX_EDGE, r.H);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${r.W} ${r.H}">${r.body}</svg>`;
  return { svg, width, height, route_included: r.routeIncluded };
}
