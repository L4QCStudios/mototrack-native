---
name: Peak speed confidence policy
description: Advisory GPS peak confidence must not rewrite measured speed or weaken route privacy.
---

Keep the measured GPS peak and raw samples, even when a brief peak looks questionable. Confidence warnings are advisory, not a replacement smoothed speed or a claim of physical-device calibration.

**Why:** The requested behavior explicitly preserves genuine brief peaks, historical records, ride credits, privacy, and the recording-time average definition.

**How to apply:** Assess evidence only when it is already available to the viewer. Missing, expired, or privacy-withheld samples mean confidence is unknown, not verified. Do not extend raw-route retention or disclose samples to other riders just to evaluate speed confidence.
