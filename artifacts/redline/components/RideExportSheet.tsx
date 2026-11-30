import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useCreateRideOverlay } from '@workspace/api-client-react';
import type { RideOverlayImage, RideOverlayOptions, RideOverlayOptionsStatsItem } from '@workspace/api-client-react';
import { Alert } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { success, tick, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { Sheet } from '@/components/Sheet';
import { errMsg, useRedline } from '@/lib/data';
import { ExportPhotoPermissionError, deliverRideOverlay } from '@/lib/ride-export/delivery';
import { DEFAULT_PLACEMENT, type ExportPhoto, type Placement } from '@/lib/ride-export/composition';
import { pickExportPhoto } from '@/lib/ride-export/photo';
import { usePhotoComposer } from '@/lib/ride-export/use-composer';

const STAT_OPTIONS: ReadonlyArray<[RideOverlayOptionsStatsItem, string]> = [['distance', 'Distance'], ['time', 'Time'], ['average', 'Average'], ['top', 'Top speed']];
const DEFAULTS: RideOverlayOptions = { layout: 'card', ink: 'light', units: 'mi', stats: ['distance', 'time', 'average'], include_route: false, include_title: false };

type ExportAction = 'preview' | 'photos' | 'share';
type Busy = null | ExportAction | 'photo';
type Outcome = null | { kind: 'saved' | 'share-closed' | 'download' | 'copied' } | { kind: 'photo-error'; message: string } | { kind: 'copy-error'; message: string; caption: boolean } | { kind: 'error'; message: string; retry: ExportAction } | { kind: 'denied'; canAskAgain: boolean };

class StaleExportError extends Error { constructor() { super('stale'); this.name = 'StaleExportError'; } }

/** Neutral checkerboard shown only behind the preview — never part of the PNG. */
function Checker({ dark, children }: { dark: boolean; children: React.ReactNode }) {
  const a = dark ? C.asphalt : C.chalk;
  const b = dark ? C.garage : C.muted;
  const cells = 12;
  return (
    <View style={{ borderRadius: radii.control, overflow: 'hidden', borderWidth: M.border, borderColor: C.border }}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
        {Array.from({ length: cells }).map((_, r) => (
          <View key={r} style={{ flex: 1, flexDirection: 'row' }}>
            {Array.from({ length: cells }).map((__, c) => <View key={c} style={{ flex: 1, backgroundColor: (r + c) % 2 ? a : b }} />)}
          </View>
        ))}
      </View>
      {children}
    </View>
  );
}

export function RideExportSheet({ open, onClose, rideId }: { open: boolean; onClose: () => void; rideId: string }) {
  const { uid } = useRedline();
  const overlay = useCreateRideOverlay({ mutation: { gcTime: 0 }, request: { headers: { 'X-Overlay-Account': uid ?? '' } } });
  const mutateRef = useRef(overlay.mutateAsync);
  mutateRef.current = overlay.mutateAsync;

  const [opts, setOpts] = useState<RideOverlayOptions>(DEFAULTS);
  const [ack, setAck] = useState(false);
  const [preview, setPreview] = useState<RideOverlayImage | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [photo, setPhoto] = useState<ExportPhoto | null>(null);
  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT);
  const { composePhoto, cancelComposition, composer } = usePhotoComposer();

  // Generation token: bumped by any change that makes in-flight results stale.
  const gen = useRef(0);
  const mounted = useRef(true);
  const busyRef = useRef(false);
  const uidRef = useRef(uid);
  const startUid = useRef(uid);
  const rideRef = useRef(rideId);
  uidRef.current = uid;
  rideRef.current = rideId;

  const invalidate = useCallback(() => { gen.current += 1; busyRef.current = false; setBusy(null); cancelComposition(); }, [cancelComposition]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; gen.current += 1; }; }, []);
  // Account switch or ride change: drop everything.
  useEffect(() => { invalidate(); setPreview(null); setPhoto(null); setOutcome(null); setAck(false); }, [uid, rideId, invalidate]);
  useEffect(() => { if (!open) { invalidate(); setPreview(null); setPhoto(null); setOutcome(null); } }, [open, invalidate]);

  const update = (patch: Partial<RideOverlayOptions>) => {
    tick();
    invalidate();
    setPreview(null);
    setOutcome(null);
    setOpts((o) => ({ ...o, ...patch }));
  };
  const toggleStat = (k: RideOverlayOptionsStatsItem) => {
    const has = opts.stats.includes(k);
    if (has && opts.stats.length === 1) return;
    const next = has ? opts.stats.filter((x) => x !== k) : [...opts.stats, k];
    update({ stats: STAT_OPTIONS.map(([v]) => v).filter((v) => next.includes(v)).slice(0, 4) });
  };

  const makeGuard = () => {
    const token = ++gen.current;
    const owner = uidRef.current;
    const ride = rideId;
    const assertCurrent = () => {
      if (!mounted.current || gen.current !== token || !owner || uidRef.current !== owner || owner !== startUid.current || rideRef.current !== ride) throw new StaleExportError();
    };
    return { token, owner, assertCurrent };
  };

  const generateFor = (owner: string | null, assertCurrent: () => void, data: RideOverlayOptions) => async () => {
    assertCurrent();
    if (!owner) throw new Error('Sign in to export this ride.');
    const img = await mutateRef.current({ rideId, data });
    overlay.reset(); // Do not retain private PNG payloads in the mutation cache.
    assertCurrent();
    return img;
  };

  const choosePhoto = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const { assertCurrent } = makeGuard();
    setBusy('photo'); setOutcome(null);
    try {
      const selected = await pickExportPhoto();
      assertCurrent();
      if (selected) {
        setPhoto(selected); setPlacement(DEFAULT_PLACEMENT); setPreview(null);
        setOpts(o => ({ ...o, layout: o.layout === 'card' ? 'strip' : o.layout }));
      }
    } catch (e) {
      if (e instanceof StaleExportError) return;
      try { assertCurrent(); } catch { return; }
      setOutcome({ kind: 'photo-error', message: errMsg(e, 'The photo could not be opened. Try a JPEG or PNG from your library.') });
    } finally {
      try { assertCurrent(); busyRef.current = false; setBusy(null); } catch { /* superseded */ }
    }
  };
  const moveOverlay = (patch: Partial<Placement>) => {
    tick(); invalidate(); setPreview(null); setOutcome(null); setPlacement(p => ({ ...p, ...patch }));
  };

  const run = async (kind: ExportAction) => {
    if (busyRef.current || !ack) return;
    busyRef.current = true;
    tick();
    const { owner, assertCurrent } = makeGuard();
    const data = opts;
    const selectedPhoto = photo, selectedPlacement = placement;
    const generate = async () => {
      const image = await generateFor(owner, assertCurrent, data)();
      if (!selectedPhoto) return image;
      assertCurrent();
      const composed = await composePhoto(selectedPhoto, image, selectedPlacement);
      assertCurrent();
      return composed;
    };
    setBusy(kind);
    setOutcome(null);
    try {
      if (kind === 'preview') {
        const img = await generate();
        assertCurrent();
        setPreview(img);
      } else {
        // Always render fresh on the server; never reuse the preview bytes.
        const result = await deliverRideOverlay(kind, generate, assertCurrent);
        assertCurrent();
        if (result === 'saved') { success(); setOutcome({ kind: 'saved' }); }
        else if (result === 'download-started') setOutcome({ kind: 'download' });
        else setOutcome({ kind: 'share-closed' });
      }
    } catch (e) {
      if (e instanceof StaleExportError) return;
      try { assertCurrent(); } catch { return; }
      warn();
      if (e instanceof ExportPhotoPermissionError) setOutcome({ kind: 'denied', canAskAgain: e.canAskAgain });
      else setOutcome({ kind: 'error', retry: kind, message: errMsg(e, kind === 'preview' ? 'The preview could not be rendered. Check your connection and retry.' : 'The PNG could not be exported. Check your connection and retry.') });
    } finally {
      try { assertCurrent(); busyRef.current = false; setBusy(null); } catch { /* superseded; invalidate already reset busy */ }
    }
  };

  const close = () => { invalidate(); setPhoto(null); setPreview(null); onClose(); };
  const copyPromotion = async (caption: boolean) => {
    if (busyRef.current || !preview?.app_download_url) return;
    const text = caption ? preview.share_text : preview.app_download_url;
    if (!text) return;
    const { assertCurrent } = makeGuard();
    try {
      assertCurrent();
      await Clipboard.setStringAsync(text);
      assertCurrent();
      success(); setOutcome({ kind: 'copied' });
    } catch (e) {
      if (e instanceof StaleExportError) return;
      try { assertCurrent(); } catch { return; }
      warn();
      setOutcome({ kind: 'copy-error', caption, message: errMsg(e, 'The text could not be copied. Try again.') });
    }
  };
  const isWeb = Platform.OS === 'web';
  const disabled = !ack || !!busy;
  const isCard = opts.layout === 'card';
  const previewRatio = photo ? photo.width / photo.height : isCard ? 4 / 5 : opts.layout === 'stamp' ? 1 : 4;

  return (
    <Sheet open={open} onClose={close} title="Share ride" eyebrow="MotoTrack PNG">
      <Body muted>Share a ride card, a transparent PNG, or a finished image using one of your own photos. Only the stats and extras you select are included.</Body>
      {composer}

      <Panel style={{ gap: space['2'] }}>
        <Caps>Your photo (optional)</Caps>
        <Body muted>Choose a photo you own or have permission to share. It stays on this device; this does not publish it or change your ride visibility.</Body>
        <Button variant="outline" icon="image" label={photo ? 'Change photo' : 'Choose photo'} loading={busy === 'photo'} disabled={!!busy} onPress={choosePhoto} testID="export-choose-photo" />
        {photo ? <>
          <Button variant="ghost" label="Remove photo" disabled={!!busy} onPress={() => { invalidate(); setPhoto(null); setPreview(null); setOutcome(null); }} testID="export-remove-photo" />
          <Text style={s.hint}>The finished PNG contains pixels only, without the photo's location metadata. Visible landmarks and selected route/title can still reveal locations. Long edge up to 1920 px.</Text>
          <Caps>Overlay position</Caps>
          <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
            {([['Left', 0.05], ['Centre', 0.5], ['Right', 0.95]] as const).map(([label, x]) => <Chip key={label} label={label} active={placement.x === x} disabled={!!busy} onPress={() => moveOverlay({ x })} testID={`export-position-${label.toLowerCase()}`} />)}
          </View>
          <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
            {([['Top', 0.05], ['Middle', 0.5], ['Bottom', 0.95]] as const).map(([label, y]) => <Chip key={label} label={label} active={placement.y === y} disabled={!!busy} onPress={() => moveOverlay({ y })} testID={`export-position-${label.toLowerCase()}`} />)}
          </View>
          <Caps>Overlay size</Caps>
          <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
            {([['Small', 0.5], ['Medium', 0.7], ['Large', 0.9]] as const).map(([label, scale]) => <Chip key={label} label={label} active={placement.scale === scale} disabled={!!busy} onPress={() => moveOverlay({ scale })} testID={`export-size-${label.toLowerCase()}`} />)}
          </View>
          <Text style={s.hint}>Choose a position and size, then tap Preview to check the finished image.</Text>
        </> : <Text style={s.hint}>Leave this empty for the original share card or transparent Strip / Stamp PNG. JPEG and PNG are supported; Apple HEIC photos work when the device provides a compatible version.</Text>}
      </Panel>
      {outcome?.kind === 'photo-error' ? <Alert variant="warning" title="Photo not opened" actionLabel="Choose another photo" onAction={choosePhoto} testID="export-photo-error">{outcome.message}</Alert> : null}

      <View style={{ gap: space['2'] }}>
        <Caps>Layout</Caps>
        <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
          <Chip label="Share card" active={isCard} disabled={!!photo} onPress={() => { if (!photo) update({ layout: 'card' }); }} testID="export-layout-card" />
          <Chip label="Strip" active={opts.layout === 'strip'} onPress={() => update({ layout: 'strip' })} testID="export-layout-strip" />
          <Chip label="Stamp" active={opts.layout === 'stamp'} onPress={() => update({ layout: 'stamp' })} testID="export-layout-stamp" />
        </View>
        <Text style={s.hint}>{photo ? 'Strip and Stamp can be positioned on your photo. Remove the photo to use a standalone share card.' : isCard ? 'A standalone portrait image with MotoTrack branding. The app download link and QR appear when a public destination is configured.' : opts.layout === 'strip' ? 'Wide lower-third band for video and landscape photos.' : 'Square badge for corners and stories.'}</Text>
      </View>

      {!isCard ? <View style={{ gap: space['2'] }}>
        <Caps>Text colour</Caps>
        <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
          <Chip label="Light text" active={opts.ink === 'light'} onPress={() => update({ ink: 'light' })} testID="export-ink-light" />
          <Chip label="Dark text" active={opts.ink === 'dark'} onPress={() => update({ ink: 'dark' })} testID="export-ink-dark" />
        </View>
        <Text style={s.hint}>Light text suits dark footage, dark text suits bright scenes. The background stays transparent either way.</Text>
      </View> : null}

      <View style={{ gap: space['2'] }}>
        <Caps>Units</Caps>
        <View style={{ flexDirection: 'row', gap: space['2'] }}>
          <Chip label="Miles" active={opts.units === 'mi'} onPress={() => update({ units: 'mi' })} testID="export-units-mi" />
          <Chip label="Kilometres" active={opts.units === 'km'} onPress={() => update({ units: 'km' })} testID="export-units-km" />
        </View>
      </View>

      <View style={{ gap: space['2'] }}>
        <Caps>Stats ({opts.stats.length} of 4)</Caps>
        <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
          {STAT_OPTIONS.map(([k, label]) => (
            <Chip key={k} label={label} active={opts.stats.includes(k)} disabled={opts.stats.length === 1 && opts.stats.includes(k)} onPress={() => toggleStat(k)} testID={`export-stat-${k}`} />
          ))}
        </View>
        <Text style={s.hint}>Keep at least one stat.</Text>
      </View>

      <View style={{ gap: space['2'] }}>
        <Caps>Extras</Caps>
        <View style={{ flexDirection: 'row', gap: space['2'], flexWrap: 'wrap' }}>
          <Chip label="Title and date" active={opts.include_title} onPress={() => update({ include_title: !opts.include_title })} testID="export-include-title" />
          <Chip label="Route line" active={opts.include_route} onPress={() => update({ include_route: !opts.include_route })} testID="export-include-route" />
        </View>
        {opts.include_route ? (
          <Alert variant="warning" title="Your route shape is recognisable">Start and end are trimmed, but the rest of the line can still reveal where you ride, and possibly where you live or work.</Alert>
        ) : null}
      </View>

      <Alert variant="warning" title="Exports leave MotoTrack" testID="export-privacy-warning">
        Saved or shared images are not covered by your ride visibility settings. Once a copy leaves MotoTrack it cannot be recalled or deleted from here.
      </Alert>
      <Chip label={ack ? 'Understood' : 'I understand'} active={ack} onPress={() => { tick(); invalidate(); setOutcome(null); setAck((v) => !v); }} testID="export-ack" />

      <Panel style={{ gap: space['3'] }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Caps>Preview</Caps>
          <Button size="sm" variant="neutral" icon="eye" label={preview ? 'Refresh preview' : 'Preview'} loading={busy === 'preview'} disabled={disabled} onPress={() => run('preview')} testID="export-preview" />
        </View>
        <Checker dark={opts.ink === 'light'}>
          {busy === 'preview' ? (
            <View style={{ aspectRatio: previewRatio }}><Skeleton h={200} style={{ flex: 1, opacity: 0.6 }} /></View>
          ) : preview ? (
            <Image testID="export-preview-image" accessibilityLabel={photo ? 'Finished photo preview' : 'Overlay preview'} source={{ uri: `data:${preview.mime_type};base64,${preview.png_base64}` }} style={{ width: '100%', aspectRatio: preview.width / preview.height }} resizeMode="contain" />
          ) : (
            <View style={{ aspectRatio: previewRatio, alignItems: 'center', justifyContent: 'center', padding: space['4'] }}>
              <Text style={[s.label, { color: opts.ink === 'light' ? C.chalk : C.asphalt, textAlign: 'center' }]}>{ack ? 'Tap Preview to render it' : 'Confirm the notice above to preview'}</Text>
            </View>
          )}
        </Checker>
        {preview ? <Text style={s.hint}>{photo ? 'Finished photo PNG. Location metadata removed.' : isCard ? 'Portrait PNG.' : 'Checkerboard shows transparency only.'} {preview.width} x {preview.height} px{opts.include_route && !preview.route_included ? '. Route left out: not enough shareable GPS or room in this layout.' : ''}</Text> : null}
      </Panel>

      {preview && !preview.app_download_url ? (
        <Alert variant="info" title="App download link not configured" testID="export-link-unavailable">The image still carries MotoTrack branding. A public app download URL is needed before a download link, QR code or sharing caption can be included.</Alert>
      ) : null}
      {preview?.app_download_url ? (
        <Panel style={{ gap: space['2'] }} testID="export-promotion">
          <Caps>Get MotoTrack</Caps>
          <Text selectable style={s.hint}>{preview.app_download_url}</Text>
          <Text style={s.hint}>The share card includes a QR for the app download page. Links printed on an image are not clickable. Paste the sharing text wherever your social app supports links.</Text>
          <Button variant="outline" icon="copy" label="Copy link" disabled={!!busy} onPress={() => copyPromotion(false)} testID="export-copy-app-link" />
          <Button variant="outline" icon="copy" label="Copy sharing text" disabled={!!busy || !preview.share_text} onPress={() => copyPromotion(true)} testID="export-copy-caption" />
        </Panel>
      ) : null}
      {outcome?.kind === 'copied' ? <Alert variant="success" title="Copied" testID="export-copied" /> : null}
      {outcome?.kind === 'copy-error' ? <Alert variant="warning" title={outcome.caption ? 'Copy sharing text' : 'Copy link'} actionLabel="Retry" onAction={() => copyPromotion(outcome.caption)} testID="export-copy-error">{outcome.message}</Alert> : null}
      {outcome?.kind === 'saved' ? <Alert variant="success" title="Saved to Photos" testID="export-saved">The PNG is in your photo library.</Alert> : null}
      {outcome?.kind === 'share-closed' ? <Alert variant="info" title="Share sheet closed" testID="export-share-closed">Check the app you picked to confirm it was sent.</Alert> : null}
      {outcome?.kind === 'download' ? <Alert variant="info" title="Download started" testID="export-download">Check your browser downloads for the PNG.</Alert> : null}
      {outcome?.kind === 'error' ? <Alert variant="danger" title="Export failed" actionLabel="Retry" onAction={() => run(outcome.retry)} testID="export-error">{outcome.message}</Alert> : null}
      {outcome?.kind === 'denied' ? (
        <Alert variant="warning" title="Photo access is off" testID="export-denied"
          actionLabel={!outcome.canAskAgain && !isWeb ? 'Open settings' : 'Try again'}
          onAction={!outcome.canAskAgain && !isWeb ? () => { Linking.openSettings().catch(() => undefined); } : () => run('photos')}>
          {outcome.canAskAgain ? 'MotoTrack needs permission to add the PNG to your library. You can also use Share PNG instead.' : 'Allow photo access in Settings, or use Share PNG instead.'}
        </Alert>
      ) : null}

      <View style={{ gap: space['2'] }}>
        {isWeb ? (
          <Button full icon="download" label="Download PNG" loading={busy === 'share'} disabled={disabled} onPress={() => run('share')} testID="export-download-png" />
        ) : (
          <>
            <Button full icon="image" label="Save to Photos" loading={busy === 'photos'} disabled={disabled} onPress={() => run('photos')} testID="export-save-photos" />
            <Button full variant="outline" icon="share" label="Share PNG" loading={busy === 'share'} disabled={disabled} onPress={() => run('share')} testID="export-share-png" />
          </>
        )}
        <Text style={s.hint}>Each save or share renders a fresh PNG from your current ride.</Text>
        <Button full variant="ghost" label={busy ? 'Cancel and close' : 'Close'} onPress={close} testID="export-close" />
      </View>
    </Sheet>
  );
}
