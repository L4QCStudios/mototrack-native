import { pngBytes, type GenerateOverlay, type ExportOutcome } from './delivery';

export async function downloadOverlay(generate: GenerateOverlay, assertCurrent: () => void): Promise<ExportOutcome> {
  assertCurrent(); const image = await generate(); assertCurrent();
  const bytes = pngBytes(image);
  const blob = new Blob([bytes.slice().buffer], { type: 'image/png' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  try {
    link.href = url; link.download = image.filename; link.rel = 'noopener';
    document.body.appendChild(link); assertCurrent(); link.click();
  } finally {
    link.remove();
    // Safari may consume the object URL after the current event loop.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return 'download-started';
}
