# MotoTrack — App Store preparation

**Status: NOT READY TO SUBMIT.** Preparation is not publication, Apple approval,
legal approval, or proof of native-device reliability.

The owner confirmed intended **USD 34.99/year and USD 5.99/month, auto-renewing Pro subscriptions**
and is still awaiting Apple Developer approval. RevenueCat Test Store purchasing
is disabled. This work does not activate real purchases, run checkout, publish a
backend, submit a binary, send push campaigns, or change saved rider data/manual Pro.

## What is prepared

- Public, unauthenticated English **draft** Privacy Policy, Terms and Support:
  `/api/legal/privacy`, `/api/legal/terms`, `/api/legal/support`.
  These are paths on the existing API, **not live production URLs**.
- Existing MotoTrack tokens/branding, accessible document navigation, explicit
  unresolved publisher/contact/retention requirements, script-free HTML,
  hash-based style CSP, no tracking scripts, no sign-in dependency.
- [Listing, screenshot inventory and reviewer notes](APP_STORE_LISTING.md).
- [Privacy, age-rating and native-configuration inventory](PRIVACY_AND_COMPLIANCE.md).
- A repeatable release gate and tests. Existing native app identity, SDK, icons,
  account data and payment/ad implementation are preserved.

Publisher settings are in
`artifacts/api-server/src/lib/legal/settings.json`; the current policy content is
in the adjacent `content.ts`. The publisher name and monitored support email were
provided by the owner and are now configured. No retention promise, store ID,
or production URL was invented. Pages deliberately stay draft: flipping a flag
does not approve the prose, remove its draft warnings or activate a contact route.
The in-app `/privacy` screen remains the existing **privacy settings** screen,
not an approved public policy.
Public policy/support and Apple EULA links are now accessible from Profile
(including signed-out use), the authentication screens, Upgrade, and the purchase
confirmation dialog. Native links use the configured shared API origin; web links
use the current origin. No session token or account identifier is put in a URL.
Link labels cover the existing 35 app languages; the documents explicitly remain
English drafts. These preview links are not permanent App Store policy URLs.
The confirmed operator is an individual using a studio name, not a confirmed
registered company; the configured privacy contact is the approved support address.
Proposed rights, content-license, consumer-protection and Utah-law clauses require
review, as do actual provider deletion and retention commitments.

See [Policy review requirements](POLICY_REVIEW.md) for the remaining decisions
and the distinction between confirmed public contact details and legal approval.

## Repeatable checks

```sh
pnpm test:release
pnpm check:release
pnpm check:release --json
# Only after an authorized deployment provides the real production URL:
pnpm check:release --verify-urls
```

- `test:release` runs synthetic checker/document regression tests, **not purchases,
  live ads, push, or native simulations**.
- `check:release` exits **1** for unresolved/failed release gates. This is expected
  now; a passing unit suite must not turn a blocked release green.
- Exit **2** means invalid/unreadable inputs; it is never a ready verdict.
- The CLI reads source/configuration and a non-secret evidence ledger at
  `docs/release/evidence.json`. It does **not** inspect secret values.
- `--verify-urls` makes read-only requests to the three actual production pages,
  rejects preview/example/local/IP URLs, redirects, login pages and draft pages.
  Obtain the production URL from deployment metadata; never construct it from
  the development domain or project name.
- The source fingerprint changes with relevant code, native configuration,
  dependencies, design-system source and localization. An evidence entry must
  reference that fingerprint, have a non-secret review/test reference and a
  verification time within seven days. Do not paste credentials or raw user data.
- Recorded external evidence is **manual evidence**, not independently confirmed
  by this command. A reference must lead to a real review/test result. The command
  cannot certify arbitrary replacement billing/ad code. Known test-only billing,
  simulated ads, and draft legal copy remain blockers even with checked boxes.
- A source PNG that can carry alpha remains unverified until resolved; valid
  source dimensions do not prove an acceptable built iOS asset catalog.

The old audit at `docs/MOTOTRACK_RELEASE_READINESS.md` is historical evidence, not
a fresh production signoff. Its passing simulations must not be substituted for
the missing store, provider and physical-device results in this ledger.

## Release gates in priority order

| Gate | Current state | Required next action |
|---|---|---|
| Apple membership | Owner says approval pending | Complete enrollment/verification before the native publishing flow. |
| Store commercial setup | Unverified | Account holder accepts applicable agreements and completes tax/banking in App Store Connect. |
| Real Pro products | Not connected | Finish the separately queued real-purchases work: approved monthly and annual auto-renewing products, both paywall choices, store credentials, shared entitlement/current offering, authenticated account identity, verified server lifecycle and restoration. Test Store mode stays off. |
| Rewarded advertising | Simulated completion remains | Finish the separately queued verified-ad work. A client completion flag must not award production credits. Review consent/privacy/SDK requirements. |
| Publisher/legal/contact | Public publisher/contact confirmed; policies remain drafts | Approve retention, provider deletion, rights handling, terms/EULA, moderation policy and language review. Rewrite/finalize drafts rather than only flipping a flag. |
| Public hosting | No published backend was found during preparation | Authorize and publish the backend/public pages when ready, obtain the actual URL from deployment metadata, and confirm public access. Do not submit development URLs. |
| In-app/store legal links | In-app draft links connected; store URLs pending | Approve the English policies, configure and verify permanent public HTTPS URLs, then use those same URLs in the live paywall and store metadata. Connected preview links do not satisfy this gate. |
| Production authentication | Unverified | Verify published environment, email delivery, password reset, enabled social callbacks and any Sign in with Apple requirement/exception. Development helper login is not proof. |
| Physical installed build | Unverified | Use the existing account/GPS release-verification task and native checklists; Expo Go/browser/native JS compilation is not enough. |
| Notifications/workers | Real delivery/scheduling unverified | Configure provider credentials, controlled scheduler/worker operation, timezone/travel checks, consent, receipts and monitoring. Do not activate mass reminders during preparation. |
| UGC moderation | Implemented; release verification remains | Shared-content screening, held-content review, reversible restrictions and audit receipts are implemented. The confirmed owner has development reviewer access. Verify the owner's review workflow and production membership, review legacy public content, and finalize policy/retention and translated notices. No guaranteed response time is claimed. |
| Native compliance | Source review only | Inspect signed build identity, alpha-free iOS icons, privacy manifests, required-reason APIs, export compliance and real permission prompts. |
| Store assets/metadata | Draft inventory | Capture truthful screenshots from the finished installed build, finalize listing/privacy/age rating, supply review access securely. |

## Native publishing sequence — owner controlled

1. Complete Apple Developer approval and required account agreements.
2. Resolve the release gates above, including the separate billing/ads/device work.
3. Review the [current Replit submission guide](https://docs.replit.com/build/mobile-publish-ios).
   Use Replit's **Publishing → Launch** flow to prepare/sign/upload the iOS build.
   Do not introduce a second EAS/prebuild/signing setup or upgrade Expo just for
   this checklist. Capture any assigned bundle ID; do not invent an app identity.
4. Test that installed build with TestFlight and a publicly reachable backend.
   Official-store sandbox/TestFlight purchase validation requires a separately
   authorized test plan; **do not re-enable RevenueCat Test Store purchasing**.
5. Enter approved public URLs, privacy declarations, age rating, actual store
   product and reviewer details. Upload real screenshots and reviewed localizations.
6. Only the owner can approve submission/public release. Passing these checks is
   not permission to submit, does not guarantee Apple's acceptance, and is not a
   claim that Android store preparation is complete.

For recording/device acceptance, reuse `docs/MOTOTRACK_NATIVE_PRESS_CHECKS.md`,
`docs/BACKGROUND_RECORDING.md`, `docs/MOTOTRACK_MUSIC_COMPATIBILITY.md`,
`docs/MOTOTRACK_BATTERY.md` and the existing release-verification task. Do not
repeat real-account destructive tests or enable notifications just to fill a row.
