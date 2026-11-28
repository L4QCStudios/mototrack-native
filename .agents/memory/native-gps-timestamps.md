---
name: Native GPS timestamp precision
description: Fractional-millisecond phone timestamps and safe persistence/retry comparisons
---

Native GPS timestamps can contain fractional milliseconds. Compare persisted
time metadata at its storage/driver round-trip precision; do not require a
millisecond-precision Date to equal the original fractional number.

**Why:** Integer-only synthetic GPS fixtures missed a real-phone upload rejection.
Date conversion removes fractional milliseconds, so a strict comparison against
the original number can reject even a newly inserted upload and every retry.

**How to apply:** Include fractional-millisecond samples in upload and idempotency
regressions. Normalize only metadata used for persistence comparisons; preserve
the original GPS sample timestamps for tracking and matching. Keep protections
against changing recording keys, point counts or materially different end times.
