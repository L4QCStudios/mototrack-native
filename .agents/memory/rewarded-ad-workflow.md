---
name: Rewarded ads and the native workflow
description: Verify native publishing compatibility before selecting a rewarded-ad SDK or enabling ride credits.
---
Treat Google AdMob as a researched candidate, not an activated integration.
Its React Native SDK requires custom native code that stock Expo Go cannot run.
The documented managed publishing path did not establish support for that SDK;
do not install it or introduce a custom development-build workflow as a workaround.
Recheck current platform support before resuming native integration.
The owner approved "Secure rewards, keep ads disabled": server-side security
preparation is authorized, but that approval is not permission to activate ads
or introduce an unsupported native publishing workflow.

**Why:** The rewarded-ad task explicitly requires supported publishing and safe
Expo Go previews. AdMob's documented installation requires a development build,
while the platform documentation consulted described a standard-Expo-only path.
RevenueCat's connection does not provide ad serving or authorize ad activation.

**How to apply:** Separate safe server-side reward hardening from native ad
delivery. Explain any blocked delivery scope and obtain agreement before
substituting an unavailable-ad screen for the requested real ads. Client
completion events are not evidence for a credit grant.

Treat delivery acknowledgment and credit entitlement as separate decisions.
Recovery evidence is deliberately short-lived; it must not become a permanent
store of unverified callback URLs or a way to carry credits into another month.

**Why:** Provider retries are brief, so successful persistence must precede a
delivery acknowledgment. But indefinite raw evidence retention increases
privacy/abuse risk, and an outage does not authorize changing the ride allowance.

**How to apply:** Preserve exact signed bytes, require cryptographic verification
on recovery, retain receipt-based deduplication across worker restarts, and check
original-month eligibility under the account lock. An intake acknowledgment,
retry, lease or dashboard status must never substitute for the signature.

Read the primary publishing documentation, not just a generated search summary.
Search summaries gave contradictory claims about custom native SDKs and Android
publishing. The primary mobile-app FAQ states that previews use Expo Go and that
EAS CLI/EAS Build are not supported on Replit; it does not establish an approved
AdMob-native publishing route. Recheck the source page if platform support changes.

Sources to recheck:
- https://docs.page/invertase/react-native-google-mobile-ads/installation/expo
- https://developers.google.com/admob/android/ssv
- https://docs.replit.com/features/artifact-types/building-mobile-apps
