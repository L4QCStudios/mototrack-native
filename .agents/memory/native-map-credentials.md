---
name: Native map credentials
description: Separate map credentials, callable server geocoding and compatible map/data-retention terms.
---

The Replit Google Maps connection does not replace the native Android map SDK's
app-restricted build-time key. Request that separate key through the secure
Secrets flow rather than reconnecting Google Maps or extracting its credentials.

**Why:** The native Android SDK authenticates from the installed app. A server
integration cannot supply its manifest credential. Embedding a server
credential would expose it.

**How to apply:** Keep the server connection and native provider configuration
separate. Explain this boundary before requesting the Android key. Apple maps
on iOS need no Google key. Native build/signing and phone tests remain separate
from JavaScript bundle verification.

Do not assume that a connected Maps integration exposes callable geocoding.

**Why:** The connection available in this workspace reported no SDK client and
rejected proxy requests as unsupported. Connected status alone did not establish
address-verification capability.

**How to apply:** Check the current connection's supported calling method before
depending on it. Do not reconnect without an authentication failure or reuse the
restricted Android key for server geocoding.

Check geocoder map-display and storage terms separately from authentication.
Google's Geocoding policies require results displayed on a map to use a Google
Map, and restrict stored content apart from specific exceptions.

**Why:** MotoTrack currently uses Apple Maps on iOS and OpenStreetMap/Leaflet on
web, and event meeting points need to persist for future rides. A separate
Google server key would not by itself make that combination compliant.

**How to apply:** Before adding street-address search, verify the current
[Google policy](https://developers.google.com/maps/documentation/geocoding/policies)
and select an approved provider compatible with the existing maps and persistent
event coordinates, including required attribution. Do not silently replace the
map stack or introduce a new provider/billing account without the user's choice.

The user approved Geoapify for street-address lookup only, retaining the existing
maps.

**Why:** Its published terms permit persistent geocoding results and use on mixed
map providers with required attribution, unlike the Google Geocoding approach
considered for this feature.

**How to apply:** Keep the API key server-only. Preserve Geoapify and source-data
attribution when storing and displaying its results; provider approval does not
authorize changing map providers or purchasing a paid plan.
