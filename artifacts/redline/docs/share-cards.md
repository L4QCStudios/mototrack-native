# Ride share cards

Open an account-owned saved ride and choose **Share ride**. The default is a
1080 × 1350 standalone PNG with MotoTrack's approved logo, wordmark and selected
statistics. Strip and stamp remain transparent PNG overlays for photos/videos.
The standalone card uses the fixed MotoTrack palette; the text-ink selector
applies to transparent overlays only.
Images download in the browser and use the existing Photos/native sharing flow
on phones. No ride is automatically posted or made public.

Routes and titles are off by default. If enabled, the existing route privacy
filter trims start/end points and hidden areas before the artwork is generated.
External image copies cannot be recalled through ride visibility settings.

## App-download promotion

Set the API server's non-secret `MOTOTRACK_DOWNLOAD_URL` environment variable to
a real public HTTPS App Store, app-download or landing-page URL, then restart or
republish the API. Keep the destination short (at most 200 URL characters) for
readability and QR scanning. Never use the private Replit preview, login links,
signed URLs, credentials or tokens. The URL is owner-configured, not accepted
from ride-export request bodies.

Configured cards print that full URL and include a scannable QR code. After a
preview, riders can copy the app link or sharing text to paste into another app.
PNG text itself is not clickable; receiving apps vary in support for links.
The sharing caption follows the rider account's chosen language, or its
last-reported device language in automatic mode.

Until a real URL is configured, cards still export with MotoTrack branding, but
contain no fake QR, private preview address or store badge. The export sheet
explicitly explains that the app-download link is unavailable. Copy-link and
caption actions only appear when the server supplies the configured destination.

PNG artwork is created on demand for its owner; it is not uploaded to a public
image host. The app-download link never exposes a ride, route, rider ID or stats.

## Finished photos

In **Share ride**, choose **Choose photo** to select one image you own or have
permission to share. Selection uses the system picker, without requesting access
to the entire library. It switches a standalone card to the transparent Strip
layout; Strip and Stamp can both be composed onto a photo. Remove the photo to
return to the original transparent export or standalone card.

Choose Left/Centre/Right, Top/Middle/Bottom and Small/Medium/Large, then tap
**Preview**. Save/share always regenerates the owner-only overlay with the current
route privacy filters before combining it with the photo locally. No photo bytes
are sent to the server. There are no new purchase gates or changes to free/Pro
rules, ride storage, or visibility.

The system requests a compatible still-image representation. JPEG and PNG are
supported; Apple HEIC/HEIF works when the platform can provide a compatible
representation. Cloud-only photos may require the OS to download the original.
Unsupported/undecodable images show an error and can be replaced. Cancelling
selection keeps the previous photo.

Photos are orientation-normalized, decoded within 1920-pixel bounds on phones,
and re-encoded. The final PNG contains only image/colour chunks, not EXIF, GPS,
XMP or text metadata. Its longest edge is at most 1920 pixels. Visible landmarks,
faces, number plates, and explicitly selected routes/titles are **not** redacted.
External copies still cannot be recalled.

### Verification and device checks

Automated checks cover picker options/cancellation, decoding bounds, placement
geometry, browser canvas draw order, native render readiness (including repeated
Android exports where cached SVG images emit no load event), iOS retina pixel
normalization, metadata stripping, owner-only API privacy and original
transparent PNG pixels. Delivery tests simulate Add Only permissions,
Android MediaStore saving, storage failure and PNG sharing. Both iOS and Android
JavaScript bundles compile with the new image manipulator.

These are **not physical-device gallery tests**. Browser downloads and mocked
native calls do not establish that Apple Photos or an Android gallery saved a
file. The public browser preview also cannot verify the signed-in export sheet.
Before a native release, run this matrix on real devices:

- iPhone: portrait HEIC (including rotated orientation), landscape JPEG, PNG,
  and an iCloud-only image; Android: camera JPEG, gallery PNG, and a cloud-backed
  picker image when supported. Confirm cancellation and unsupported-file recovery.
- Preview and save both composed Strip/Stamp images and the original transparent
  Strip/Stamp PNG. Reopen the **saved file** in Apple Photos / the Android
  gallery, check orientation, dimensions, correct overlay placement and glyphs;
  open transparent PNGs over another background to confirm alpha.
- Start with iOS Add Only access denied, then allowed; try Share PNG without
  Photos access. On Android 29+, confirm saving does not request library reads.
  Check older Android write-permission handling if that OS is supported.
- Share to an actual receiving app. Check the attachment opens even after the
  chooser closes. A closed chooser alone is not a successful send.
- Inspect the exported original file for GPS/EXIF/XMP/text metadata. The gallery
  may separately assign its own import time or other library-side properties.
- Verify route/title stay off unless selected, hidden route areas remain
  trimmed, visibility stays unchanged, and switching accounts/closing during
  generation prevents stale output delivery.

Run the focused checks from the workspace root:

```sh
pnpm exec tsc -b lib/api-client-react
pnpm --filter @workspace/redline run typecheck
node --test artifacts/redline/components/ride-export.test.cjs artifacts/redline/lib/ride-export/*.test.cjs
node scripts/node_modules/tsx/dist/cli.mjs --test artifacts/api-server/src/lib/ride-overlay/overlay.test.ts
```
