---
name: Native map credentials
description: Distinguish the Google Maps server connection from Android SDK configuration.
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
