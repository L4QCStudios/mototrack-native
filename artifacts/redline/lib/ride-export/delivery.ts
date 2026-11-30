import { Platform } from 'react-native';
import type { RideOverlayImage } from '@workspace/api-client-react';

export class ExportPhotoPermissionError extends Error {
  constructor(public canAskAgain: boolean) {
    super(canAskAgain ? 'Allow photo saving to save this PNG, or use Share PNG instead.' : 'Photo saving is disabled. Open Settings to allow it, or use Share PNG instead.');
    this.name = 'ExportPhotoPermissionError';
  }
}
export type ExportOutcome = 'saved' | 'share-sheet-closed' | 'download-started';
export type GenerateOverlay = () => Promise<RideOverlayImage>;
export function pngBytes(image: RideOverlayImage): Uint8Array {
  if (image.mime_type !== 'image/png' || !/^[\w.-]+\.png$/i.test(image.filename) || image.png_base64.length > 22_000_000)
    throw Error('The export was not a supported PNG image. Please retry.');
  const bytes = Uint8Array.from(atob(image.png_base64), c => c.charCodeAt(0));
  if (bytes.length < 45 || ![137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n))
    throw Error('The exported PNG was incomplete. Please retry.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 || bytes[24] !== 8 || ![2, 6].includes(bytes[25]) ||
      view.getUint32(16) !== image.width || view.getUint32(20) !== image.height ||
      image.width <= 0 || image.height <= 0 || image.width > 1920 || image.height > 1920 ||
      view.getUint32(bytes.length - 12) !== 0 || view.getUint32(bytes.length - 8) !== 0x49454e44)
    throw Error('The PNG format was invalid. Please retry the export.');
  return bytes;
}
export async function deliverRideOverlay(target: 'photos' | 'share', generate: GenerateOverlay, assertCurrent: () => void): Promise<ExportOutcome> {
  assertCurrent();
  if (Platform.OS === 'web') {
    const { downloadOverlay } = await import('./download.web');
    return downloadOverlay(generate, assertCurrent);
  }
  const { deliverNativeOverlay } = await import('./save.native');
  return deliverNativeOverlay(target, generate, assertCurrent);
}
