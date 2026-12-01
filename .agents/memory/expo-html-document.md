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

Do not diagnose a blank initial route from a short-delay screenshot alone.
Wait for that route's actual heading or recovery state in a fresh browser.

**Why:** Cold Events and event-detail links briefly showed only navigation or
bundling UI, then rendered correctly on both preview hosts. Expo's development
route compilation took roughly 14–16 seconds in the observed run.

**How to apply:** Verify a nested link as the first navigation in a signed-out
context, without opening Home first. Treat the timing as an observation, not a
fixed delay or production performance promise. Preserve inactive-scene hiding
and mounted form state unless a settled-browser failure demonstrates a defect.
