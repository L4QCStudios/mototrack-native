---
name: Android release identity
description: Owner constraints on the native Android release and continuity with the existing Play listing.
---
Use native Expo for MotoTrack Android releases, not PWABuilder. Preserve package
`com.l4qcstudios.mototrack` and the existing signing key. Do not generate replacement
signing credentials or create another package to bypass a blocked release.

**Why:** The owner explicitly requested native GPS recording and continuity with
the existing Google Play internal-test application.

**How to apply:** Verify the existing signing/upload certificate through the
authorized build provider before releasing a new bundle. Do not infer that a
connected Play account provides the original signing key.
