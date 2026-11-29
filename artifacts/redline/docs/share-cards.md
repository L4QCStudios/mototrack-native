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
