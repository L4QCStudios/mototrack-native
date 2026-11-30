import { PixelRatio, Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { RideOverlayImage } from '@workspace/api-client-react';
import { composedImage, type ExportPhoto } from './composition';

/** iOS SVG snapshots use screen-density points; Android uses bitmap pixels. */
export function snapshotSize(photo: ExportPhoto) {
  const density = Platform.OS === 'ios' ? PixelRatio.get() : 1;
  return { width: Math.ceil(photo.width / density), height: Math.ceil(photo.height / density) };
}

export async function prepareSnapshot(base64: string, photo: ExportPhoto, overlay: RideOverlayImage) {
  if (Platform.OS !== 'ios') return composedImage(base64, photo, overlay);
  // UIKit rounds point bounds to device pixels. Re-encode at exact target
  // dimensions with the manipulator's scale=1 renderer, avoiding 3x PNGs.
  const context = ImageManipulator.manipulate(`data:image/png;base64,${base64}`, { maxWidth: 1923, maxHeight: 1923 });
  let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  let temporaryUri: string | undefined;
  try {
    context.resize({ width: photo.width, height: photo.height });
    rendered = await context.renderAsync();
    const output = await rendered.saveAsync({ format: SaveFormat.PNG, base64: true });
    temporaryUri = output.uri;
    if (!output.base64) throw Error('The finished photo could not be encoded.');
    return composedImage(output.base64, photo, overlay);
  } finally {
    rendered?.release(); context.release();
    if (temporaryUri) {
      try { const { File } = await import('expo-file-system'); await new File(temporaryUri).delete(); } catch { /* Temporary file may already be gone. */ }
    }
  }
}
