import type { RideOverlayImage } from '@workspace/api-client-react';
import { pngBytes } from './delivery';

export type ExportPhoto = { uri: string; width: number; height: number };
/** Position is a fraction of the available travel, not of the image width. */
export type Placement = { x: number; y: number; scale: number };
export const DEFAULT_PLACEMENT: Placement = { x: 0.5, y: 0.95, scale: 0.9 };

export function overlayFrame(photo: ExportPhoto, overlay: Pick<RideOverlayImage, 'width' | 'height'>, placement: Placement) {
  if (![photo.width, photo.height, overlay.width, overlay.height].every(n => Number.isFinite(n) && n > 0 && n <= 1920) ||
      ![placement.x, placement.y, placement.scale].every(Number.isFinite)) throw Error('Invalid photo composition.');
  const scale = Math.max(0.25, Math.min(1, placement.scale));
  const factor = Math.min(photo.width / overlay.width, photo.height / overlay.height) * scale;
  const width = overlay.width * factor, height = overlay.height * factor;
  return { width, height, x: (photo.width - width) * Math.max(0, Math.min(1, placement.x)), y: (photo.height - height) * Math.max(0, Math.min(1, placement.y)) };
}

/** Keep only PNG pixel/colour chunks. Never forward EXIF, XMP, text or GPS. */
export function composedImage(base64: string, photo: ExportPhoto, overlay: RideOverlayImage): RideOverlayImage {
  const image = { ...overlay, png_base64: base64, width: photo.width, height: photo.height, filename: 'MotoTrack-photo.png' };
  const bytes = pngBytes(image);
  const parts = [bytes.subarray(0, 8)];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const allowed = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'sRGB', 'gAMA', 'cHRM']);
  let offset = 8, hasPixels = false;
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) throw Error('The composed PNG was incomplete.');
    const length = view.getUint32(offset), end = offset + length + 12;
    if (end > bytes.length) throw Error('The composed PNG was incomplete.');
    const kind = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (kind === 'IDAT') hasPixels = true;
    if (allowed.has(kind)) parts.push(bytes.subarray(offset, end));
    else if (kind[0] === kind[0].toUpperCase()) throw Error('Unsupported PNG image data.');
    offset = end;
    if (kind === 'IEND') break;
  }
  if (!hasPixels || offset !== bytes.length) throw Error('The composed PNG was incomplete.');
  // Avoid spreading a multi-megabyte array onto the JS stack.
  const strings: string[] = [];
  for (const part of parts) for (let i = 0; i < part.length; i += 8192) strings.push(String.fromCharCode(...part.subarray(i, i + 8192)));
  return { ...image, png_base64: btoa(strings.join('')) };
}
