import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, View } from 'react-native';
import Svg, { Image as SvgImage } from 'react-native-svg';
import type { RideOverlayImage } from '@workspace/api-client-react';
import { overlayFrame, type ExportPhoto, type Placement } from './composition';
import { prepareSnapshot, snapshotSize } from './snapshot.native';

type Job = { id: number; photo: ExportPhoto; overlay: RideOverlayImage; placement: Placement; resolve: (image: RideOverlayImage) => void; reject: (error: Error) => void };
let sequence = 0;

/** Native pixel renderer. Keep Android's decoded bitmaps pinned while drawing. */
function RasterJob({ job }: { job: Job }) {
  const svg = useRef<Svg>(null);
  const android = Platform.OS === 'android';
  const [photoDecoded, setPhotoDecoded] = useState(false);
  const [overlayDecoded, setOverlayDecoded] = useState(false);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [overlayLoaded, setOverlayLoaded] = useState(false);
  const decoded = !android || (photoDecoded && overlayDecoded);
  const ready = decoded && (android || (photoLoaded && overlayLoaded));
  const frame = overlayFrame(job.photo, job.overlay, job.placement);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      try {
        svg.current?.toDataURL(async (base64) => {
          if (cancelled) return;
          try {
            const image = await prepareSnapshot(base64, job.photo, job.overlay);
            if (!cancelled) job.resolve(image);
          } catch (e) { if (!cancelled) job.reject(e instanceof Error ? e : Error('Photo composition failed.')); }
        }, snapshotSize(job.photo));
      } catch (e) { job.reject(e instanceof Error ? e : Error('Photo composition failed.')); }
    });
    return () => { cancelled = true; cancelAnimationFrame(raf); };
  }, [ready, job]);
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }} collapsable={false}>
      {android ? <>
        {/* Android SVG skips onLoad on Fresco bitmap-cache hits. React Native
            Image emits onLoad for cached AND uncached final images. These
            mounted, unresized images pin the full decoded bitmaps in the same
            Fresco pipeline before SVG mounts, avoiding both cache-event hangs
            and a first capture while SVG's async loader is still pending. */}
        <Image source={{ uri: job.photo.uri }} resizeMethod="none" fadeDuration={0}
          style={{ width: 1, height: 1 }} onLoad={() => setPhotoDecoded(true)}
          onError={() => job.reject(Error('The photo could not be decoded. Try a JPEG or PNG.'))} />
        <Image source={{ uri: `data:image/png;base64,${job.overlay.png_base64}` }} resizeMethod="none" fadeDuration={0}
          style={{ width: 1, height: 1 }} onLoad={() => setOverlayDecoded(true)}
          onError={() => job.reject(Error('The overlay could not be decoded. Retry the export.'))} />
      </> : null}
      {decoded ? <Svg ref={svg} width={320} height={320 * job.photo.height / job.photo.width} viewBox={`0 0 ${job.photo.width} ${job.photo.height}`} preserveAspectRatio="none">
        <SvgImage href={job.photo.uri} width={job.photo.width} height={job.photo.height} preserveAspectRatio="none" onLoad={() => setPhotoLoaded(true)} />
        <SvgImage href={`data:image/png;base64,${job.overlay.png_base64}`} {...frame} preserveAspectRatio="none" onLoad={() => setOverlayLoaded(true)} />
      </Svg> : null}
    </View>
  );
}

export function usePhotoComposer() {
  const [job, setJob] = useState<Job | null>(null);
  const rejectRef = useRef<((error: Error) => void) | null>(null);
  const cancelComposition = useCallback(() => { rejectRef.current?.(Error('Photo composition cancelled.')); }, []);
  useEffect(() => cancelComposition, [cancelComposition]);
  const composePhoto = (photo: ExportPhoto, overlay: RideOverlayImage, placement: Placement): Promise<RideOverlayImage> =>
    new Promise((resolve, reject) => {
      rejectRef.current?.(Error('Photo composition superseded.'));
      let settled = false;
      const finish = (image?: RideOverlayImage, error?: Error) => {
        if (settled) return;
        settled = true; clearTimeout(timeout); rejectRef.current = null; setJob(null);
        if (image) resolve(image); else reject(error ?? Error('Photo composition failed.'));
      };
      const timeout = setTimeout(() => finish(undefined, Error('The photo could not be rendered. Try a smaller JPEG or PNG.')), 20000);
      rejectRef.current = error => finish(undefined, error);
      setJob({ id: ++sequence, photo, overlay, placement, resolve: image => finish(image), reject: error => finish(undefined, error) });
    });
  return { composePhoto, cancelComposition, composer: job ? <RasterJob key={job.id} job={job} /> : null };
}
