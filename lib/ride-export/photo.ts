import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ExportPhoto } from './composition';

/** The system picker grants access to one selected file, not the whole library. */
export async function pickExportPhoto(): Promise<ExportPhoto | null> {
  // Call directly from the press event, before any await (required by browsers).
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsMultipleSelection: false, allowsEditing: false,
    exif: false, quality: 0.95,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.uri || asset.type === 'video') throw Error('Choose a still photo from your library.');
  // Downsample during decode on phones, apply orientation, and re-encode pixels.
  // A HEIC/HEIF original is accepted when the platform supplies a compatible image.
  const context = ImageManipulator.manipulate(asset.uri, { maxWidth: 1920, maxHeight: 1920 });
  let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  let temporaryUri: string | undefined;
  try {
    // Web currently ignores decode bounds. Explicit resize also bounds its output.
    if (asset.width > 1920 || asset.height > 1920) {
      context.resize(asset.width >= asset.height ? { width: 1920 } : { height: 1920 });
    }
    rendered = await context.renderAsync();
    const output = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.95, base64: true });
    temporaryUri = output.uri;
    if (!output.base64 || output.width < 1 || output.height < 1 || output.width > 1920 || output.height > 1920)
      throw Error('This photo could not be prepared. Try a JPEG or PNG from your library.');
    return { uri: `data:image/jpeg;base64,${output.base64}`, width: output.width, height: output.height };
  } finally {
    rendered?.release(); context.release();
    if (temporaryUri && Platform.OS !== 'web') {
      try { const { File } = await import('expo-file-system'); await new File(temporaryUri).delete(); } catch { /* Private temporary cache may already be gone. */ }
    } else if (temporaryUri?.startsWith('blob:')) URL.revokeObjectURL(temporaryUri);
  }
}
