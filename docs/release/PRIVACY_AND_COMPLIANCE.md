# MotoTrack — privacy, safety and native release inventory

This is an implementation inventory for the publisher's review, **not a completed
App Privacy form, legal opinion, age-rating decision or signed-build inspection**.
The final binary, active third-party services and real retention practices govern
the answers. “Private ride” does not mean “not collected” when a route is synced.

## Data inventory for App Privacy review

| Area | Current use/source | Review direction |
|---|---|---|
| Account/contact | Clerk identity, sign-in information, profile/handle/photo; app records linked to account ID | Review Contact Info, Identifiers and User Content. Email/auth-provider collection counts even if not displayed in a public profile. |
| Precise location | GPS ride samples, route recording and saved routes; optional discovery/matching, nearby-event lookup and host meeting pins | Treat precise location as potentially linked to account. Background use is user-started ride recording, not passive public live tracking. |
| Approximate location | Derived event distances, weather/map queries, provider/network location | Review separately where collected/retained by app or providers. |
| Photos/content | Rider/bike/ride images, descriptions, comments, events and meeting details | Review Photos/Videos and Other User Content; exported external copies cannot be revoked. |
| Identifiers/notifications | User IDs, push tokens, account opt-ins, device/timezone check-ins | Review identifiers and relevant usage data. No SDK/notification “not tracking” inference from a silent sound setting. |
| Purchases | Intended store/RevenueCat transaction and entitlement lifecycle | Review Purchase History once live stores are connected. MotoTrack has no card-entry form; this does not eliminate purchase-data disclosure. |
| Usage/community | Qualifying ride/event participation, RSVPs, crew relations, cheers, leaderboard credit, blocks/reports | Review Product Interaction, Other User Content and purposes. Rankings are app participation, not racing. |
| Safety screening/review | Selected shared text, normalized photo copies, screening outcomes, held-content summaries, moderator membership and decision receipts | OpenAI processes prospective shared content via Replit AI Integrations. Do not include GPS/routes, contacts, birth dates, private ride drafts or garage service notes. Account deletion removes owned review content and anonymizes related receipts; a reporter's identity/text are removed while a minimal case can remain to keep restrictions reversible. Final retention still requires publisher review. |
| Garage/activity | Bikes, mileage, service history, ride timing/statistics | Classify actual fields accurately, including whether any activity belongs under Fitness or Other Data. No HealthKit integration is claimed. |
| Diagnostics | Server request/error/job records and any enabled production diagnostics/SDK behavior | Determine actual collection, linkage and retention. Do not claim no logs merely because credentials are redacted. |
| Private adult check | Optional birth date for riders-you-passed discovery consent | Review Other Data/age-related handling and retention; this check does not establish the entire app's App Store age rating. |

For **each** collected category record: app/provider, purpose, linked to identity,
tracking under Apple's definition, collection method, retention, deletion/export
behavior and responsible owner. A private visibility setting or HTTPS does not
remove a collection disclosure.

### Provider inventory to verify

- **Clerk:** identity/account information, enabled email/social authentication,
  authentication delivery, production account deletion and any SDK diagnostics.
- **Replit:** API hosting, PostgreSQL app data and stored media; confirm actual
  regions, contracts, retention, storage-object cleanup, backups and access.
- **RevenueCat and Apple/Google stores:** customer/transaction identifiers and
  subscription history. Current code is Test Store-only and mode is disabled.
  Review live SDK/store collection after the separate integration work.
- **Apple Maps/Google Maps/OpenStreetMap tiles:** maps/tiles, viewport/coordinate
  requests and network metadata. Review native credentials, provider policies,
  attribution and externally opened meeting coordinates.
- **Open-Meteo:** weather requests include selected coordinates.
- **OpenAI via Replit AI Integrations:** owner-approved text/image safety screening
  before sharing. Requests use selected shared fields and EXIF-stripped images;
  store:false is requested, not a zero-retention guarantee. Provider terms, regions,
  international transfer and final retention disclosure remain publisher review items.
- **Expo Push Service/APNs/FCM:** configured push delivery uses device tokens,
  message payloads and receipts. Review actual production provisioning/scheduling.
- **Advertising provider:** **not connected**. Decide the actual provider and
  review SDK collection, fraud verification, consent, child/region rules, privacy
  declarations and any App Tracking Transparency requirement before activation.
  Prepared server recovery can temporarily hold original callback query bytes
  (opaque intent/subject IDs, unit/network/transaction, earned timestamp and
  signature). Intake is not publicly enabled. Each query is at most 8 KiB and
  the inbox is capped at 2,000 rows, with a 48-hour recovery window. Cleanup has
  a short active-lease grace and requires a running worker; stopped workers do
  not constitute a guaranteed deletion deadline. Pending stored callbacks cascade
  on account deletion. Only aggregate health metrics and the existing minimal
  receipt deduplication remain. See `rewarded-ads.md` before approving policy text.

Do not mark Apple's “tracking” answer as “No” simply because ads are placeholders,
nor add an ATT prompt “just in case.” Classify actual cross-app/site tracking and
third-party purposes for the final integrated build. This preparation does not
choose a provider, enable tracking or send real ad/push traffic.

## Retention and deletion: unresolved legal/operational decisions

Source review found:

- User-initiated app-account deletion removes app account and related records,
  invalidates social state and retains deletion tombstones. Local ride cleanup
  is attempted and failure is surfaced rather than silently discarded.
- Raw GPS cleanup uses a 90-day window. Staged-upload cleanup includes expired
  ended uploads and abandoned uploads. Group suggestions also expire.
- The existence of cleanup code is **not evidence that production scheduling
  runs, old objects are erased, backups expire, or authentication-provider deletion
  completes**. Do not turn these into guaranteed policy deadlines without proof.

Publisher must approve periods and legal bases for account/profile/content,
GPS/derived routes, staged/unsynced data, media objects, reports, tombstones,
diagnostics, receipts and backups. Verify other signed-in devices' local copies,
provider deletion/retry handling and lawful retained records. Document rights
requests, children's privacy, international transfers and disclosure recipients.

Current public pages explicitly say these are unresolved drafts. The owner has
provided the public publisher name and monitored support email, now configured
on all three documents. An effective date and policy approval remain missing.
See `POLICY_REVIEW.md` for the outstanding decisions. Finalize accurate pages and put
their links both in the app and the store/paywall. For a later Google Play
release, separately verify its Data Safety and web account-deletion requirements.

## Community content and age rating

Photos, comments, public rides, rider profiles and events are user-generated
content. Reporting/blocking source paths exist, but source review has **not**
established a complete pre-publication objectionable-content filter, staffed
response process or takedown target. These are release blockers under Apple's
user-generated-content rules, not optional marketing polish.

Complete the current age-rating questionnaire in App Store Connect using actual
feature availability, content and controls. Review UGC/community communication,
content frequency, location-sharing implications, external web access if any,
advertising and any contest/leaderboard questions. A participation leaderboard
does not imply gambling or cash prizes; do not invent either. Do not guess a
global rating or infer 18+ for the whole app from the separate discovery consent
check. Do not select Kids-category compliance without an intentional compliant
product and verified SDK behavior.

If third-party primary social login is enabled, review Apple's Sign in with Apple
requirement and applicable exceptions. Check the actual native authentication
build; do not treat browser helper sign-in as production verification.

## Focused native configuration findings

Reviewed the current static `artifacts/redline/app.json` and relevant source:

- Existing app name/slug/scheme/version and installed Expo SDK are preserved.
  No EAS/prebuild, native binary, signing setup or SDK replacement was performed.
  The offline dependency check reported "up to date" but explicitly warned that
  offline validation is unreliable. Metro separately advertised an Expo update
  from 58.0.26 to 58.1.0 and possible updates to eight other packages. This is
  **not compatibility signoff**: reconcile current SDK-compatible metadata and
  Apple's current build-tool requirements during native release verification,
  without an unreviewed SDK upgrade.
- iOS `supportsTablet` is false. No iOS bundle ID or Android package is declared
  in this file. Replit Launch may assign/configure identity; inspect its actual
  signed output and match store records rather than inventing identifiers.
- Foreground/background location purpose strings and background location plugin
  flags exist on iOS/Android, with Android foreground-service support declared.
  Actual native manifests/entitlements, permission wording and locked-screen
  operation remain unverified.
- Camera/photo configuration disables microphone requests; Android blocks
  `RECORD_AUDIO`. No change to music/audio sessions was introduced. Real Spotify/
  Apple Music coexistence and battery drain still require physical testing.
- Notifications, SQLite, sharing, media library, localization, secure storage,
  camera and Maps plugin declarations exist. Installed plugins/versions and
  final native privacy manifests/required-reason APIs need build review.
- The source icon is a 1024×1024 PNG that can carry alpha. This is not a signed
  iOS icon inspection. Confirm an alpha-free app-icon asset before submission.
- Thirty-five app locales are declared. This does not certify native-speaker
  translation, legal translations, screenshot localization or every permission
  string. Review RTL, non-Latin truncation, accessibility and safety/purchase copy.

Native JS compilation is useful but not an installed binary. Physical background
GPS, OS eviction/force-quit recovery, real map credentials, music, battery, push,
Photos export, cross-account privacy and official-store entitlements remain gates.
Reuse the existing native release-verification task rather than starting duplicate
test campaigns from this document.

## Official references consulted

- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/):
  completeness, UGC safety, subscriptions, login, privacy and deletion.
- [App Privacy details](https://developer.apple.com/app-store/app-privacy-details/).
- [Set an age rating](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating).
- [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications).
- [Replit iOS submission guide](https://docs.replit.com/build/mobile-publish-ios).
- [Replit Apple account setup](https://docs.replit.com/build/mobile-apple-account).

Recheck current official forms/guidance at submission; preparation cannot guarantee
approval or substitute for publisher/legal decisions.
