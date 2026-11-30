import type { RideOverlayImage } from '@workspace/api-client-react';
import { composedImage, overlayFrame, type ExportPhoto, type Placement } from './composition';

async function load(uri: string): Promise<HTMLImageElement> {
  const image = new Image();
  const loaded = new Promise<HTMLImageElement>((resolve, reject) => {
    const timeout = setTimeout(() => { image.src = ''; reject(Error('This photo took too long to open. Try a smaller JPEG or PNG.')); }, 20000);
    image.onload = () => { clearTimeout(timeout); resolve(image); };
    image.onerror = () => { clearTimeout(timeout); reject(Error('This photo could not be decoded. Try a JPEG or PNG.')); };
  });
  image.src = uri;
  return loaded;
}
const cancelComposition = () => { /* Delivery guards discard stale browser decodes. */ };

export function usePhotoComposer() {
  return {
    composer: null,
    cancelComposition,
    composePhoto: async (photo: ExportPhoto, overlay: RideOverlayImage, placement: Placement): Promise<RideOverlayImage> => {
      const frame = overlayFrame(photo, overlay, placement);
      const canvas = document.createElement('canvas');
      canvas.width = photo.width; canvas.height = photo.height;
      try {
        const context = canvas.getContext('2d');
        if (!context) throw Error('Image rendering is unavailable in this browser.');
        const [background, foreground] = await Promise.all([load(photo.uri), load(`data:image/png;base64,${overlay.png_base64}`)]);
        context.drawImage(background, 0, 0, photo.width, photo.height);
        context.drawImage(foreground, frame.x, frame.y, frame.width, frame.height);
        return composedImage(canvas.toDataURL('image/png').split(',')[1], photo, overlay);
      } finally { canvas.width = 0; canvas.height = 0; }
    },
  };
}
