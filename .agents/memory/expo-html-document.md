---
name: Expo web document bootstrap
description: SDK 58 custom HTML documents must preserve the server's injected assets and document attributes.
---
With this app's Expo Router version, a custom `+html` must consume
`useServerDocumentContext()` from `expo-router/html` and render its `headNodes`,
`bodyNodes`, `htmlAttributes` and `bodyAttributes`.

**Why:** An older custom-document pattern returned valid HTML with status200
but omitted every bootstrap script and stylesheet, leaving a blank browser
preview with no client console errors. The installed SDK58 declaration documents
the injection contract.

**How to apply:** Preserve all four values when adding metadata or changing the
HTML shell. Check the returned HTML contains bootstrap scripts, not just that
the route answers successfully. Do not restructure native providers to fix this.
