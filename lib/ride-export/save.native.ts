import { Platform } from 'react-native';
import { ExportPhotoPermissionError, pngBytes, type GenerateOverlay, type ExportOutcome } from './delivery';

let sequence = 0;
export async function deliverNativeOverlay(target: 'photos' | 'share', generate: GenerateOverlay, assertCurrent: () => void): Promise<ExportOutcome> {
  assertCurrent();
  // Modern Android inserts this app's own PNG through MediaStore. It needs no
  // access to anyone's existing photos. iOS requests Add Only, not library reads.
  const photos = target === 'photos' ? await import('expo-media-library') : null;
  if (photos && (Platform.OS === 'ios' || Number(Platform.Version) < 29)) {
    let permission = await photos.getPermissionsAsync(true, ['photo']); assertCurrent();
    if (!permission.granted && permission.canAskAgain) {
      permission = await photos.requestPermissionsAsync(true, ['photo']); assertCurrent();
    }
    if (!permission.granted) throw new ExportPhotoPermissionError(permission.canAskAgain);
  }
  const sharing = target === 'share' ? await import('expo-sharing') : null;
  if (sharing && !await sharing.isAvailableAsync()) throw Error('File sharing is unavailable here. Try Save to Photos instead.');
  assertCurrent();
  const image = await generate(); assertCurrent();
  const bytes = pngBytes(image), { File, Paths, Directory } = await import('expo-file-system');
  const directory = new Directory(Paths.cache, 'mototrack-exports');
  directory.create({ intermediates: true, idempotent: true });
  const now = Date.now();
  // Android's chooser can return before the receiving editor has read the URI.
  // Retain shared source files; prune only our own day-old cache files on use.
  for (const entry of directory.list()) {
    const match = /^MotoTrack-(\d+)-\d+\.png$/.exec(entry.name);
    if (entry instanceof File && match && +match[1] < now - 86400000) {
      try { await entry.delete(); } catch { /* A shared/OS-managed cache file can already be gone. */ }
    }
  }
  assertCurrent();
  const file = new File(directory, `MotoTrack-${now}-${++sequence}.png`);
  let shared = false;
  try {
    assertCurrent(); file.create(); await file.write(bytes); assertCurrent();
    if (target === 'photos') {
      // SDK 58's Asset.create imports the file URL itself, preserving original
      // PNG bytes/alpha rather than converting a screenshot or UIImage to JPEG.
      await photos!.Asset.create(file.uri);
      return 'saved';
    }
    shared = true;
    await sharing!.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share MotoTrack overlay' });
    // The OS does not report whether an external recipient actually saved it.
    return 'share-sheet-closed';
  } finally {
    if (!shared) try { await file.delete(); } catch { /* OS may already have reclaimed this temporary cache file. */ }
  }
}
