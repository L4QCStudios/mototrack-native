import QRCode from "qrcode";
import { tokens } from "@workspace/mototrack-ui/tokens";
import { resolveLanguage, translateFromCatalog } from "@workspace/i18n";
import { catalogs } from "@workspace/i18n/catalogs";

/** Owner-configured app destination only. Never derive this from a request Host,
 * a rider payload, a development hostname or a private ride URL. */
export function downloadDestination(value: string | undefined = process.env.MOTOTRACK_DOWNLOAD_URL): string | null {
  if (!value?.trim()) return null;
  const invalid = () => new Error("MOTOTRACK_DOWNLOAD_URL must be a public HTTPS app-download or landing-page URL without credentials or private tokens.");
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw invalid(); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.port ||
      !host.includes(".") || /[:]/.test(host) || /^[\d.]+$/.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|invalid|test)$/.test(host) ||
      host.endsWith(".replit.dev") || host.endsWith(".replit.local") ||
      [...url.searchParams.keys()].some(key => /token|secret|password|credential|signature|session|api[-_]?key|^key$|project-protection-bypass/i.test(key)) ||
      url.href.length > 200) throw invalid();
  return url.href;
}

/** Vector QR with a four-module quiet zone, normalized to 0..1. No I/O, remote
 * image embeds, tracking pixels or request-controlled SVG. */
export function appDownloadQr(url: string): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const size = qr.modules.size, edge = size + 8, path: string[] = [];
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    if (qr.modules.get(row, col)) path.push(`M${col + 4} ${row + 4}h1v1h-1z`);
  }
  const brand = tokens.foundation.brand;
  return `<g transform="scale(${1 / edge})" shape-rendering="crispEdges"><rect width="${edge}" height="${edge}" fill="${brand.chalk}"/><path d="${path.join("")}" fill="${brand.asphalt}"/></g>`;
}

export function ridePromotion(value?: string, language = "en") {
  const url = downloadDestination(value);
  return {
    url,
    qrSvg: url ? appDownloadQr(url) : null,
    shareText: url ? translateFromCatalog(catalogs[resolveLanguage([language])],
      "I recorded my ride with MotoTrack. Get the app: {url}", { url }) : null,
  };
}
