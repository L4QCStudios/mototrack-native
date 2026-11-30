---
name: Compiled UI verification
description: Why render regressions must exercise MotoTrack's production localization transform.
---

Tests of localized components must exercise the production Babel localization
transform, not just TypeScript-to-JavaScript output.

**Why:** Source-only render tests passed while the production transform treated
an app-owned metadata list of React elements as one translatable string. That
crashed owner ride detail even with the export sheet closed.

**How to apply:** For localization-related render failures, include the real
localization transform before emitting the test component. Keep translation
inputs scalar strings; never hide a compiler mistake by stringifying React
children or making the translator silently accept arbitrary objects.
