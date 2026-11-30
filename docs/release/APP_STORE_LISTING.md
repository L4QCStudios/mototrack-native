# MotoTrack — draft App Store listing and review packet

**Draft only. Do not submit until `README.md` gates are resolved.** English copy
below needs publisher review. No store URL, app identifier, legal entity,
reviewer credentials or installed-build screenshot has been invented.

## Proposed listing copy

**Name:** MotoTrack

**Subtitle:** Record rides. Find your crew.

**Suggested category:** Lifestyle; evaluate Sports as a secondary category.
The publisher must choose based on the actual release, not an implied racing game.

**Keywords draft:** motorcycle,ride,garage,crew,events,logbook,maintenance

**Description draft — validate every claim against the release build:**

MotoTrack brings your motorcycle rides, garage and riding community together.

RECORD YOUR RIDES  
Start a ride, record its route and review distance, duration and speed statistics.
With the right permissions in an installed app, recording can continue while
your screen is locked or you use another app. GPS quality and operating-system
restrictions can affect recording.

RIDE WITH YOUR CREW  
Choose Public, Crew or Private visibility for saved rides. Connect with other
riders, share ride photos and export a MotoTrack-branded ride image. App-wide
participation rankings reward qualifying rides and corroborated led events,
not who rides fastest.

FIND LOCAL EVENTS  
Discover nearby events using your phone's current location. Host a ride with a
confirmed meeting point, RSVP, and keep access to your hosted and Going events
when travelling.

LOOK AFTER YOUR BIKE  
Keep motorcycles and service mileage in your garage. Choose optional reminders
for riding, events and Garage service milestones when supported and enabled.

CHOOSE YOUR PLAN  
Free includes one usable motorcycle and five qualifying rides per UTC calendar
month. Extra motorcycles can remain visible but locked. Active Pro unlocks all
motorcycles, unlimited rides and no ads, with no additional plan-based
restrictions on existing features. Expiring Pro does not delete saved motorcycles.

Ride responsibly. MotoTrack is not an emergency service, professional maintenance
advice or precision track instrumentation.

**Do not paste a draft URL or promise live ads/purchases.** The optional extra-ride
ad claim must be added only after real verified advertising works in the
submitted build. Add official subscription text only after real store setup.
Do not promote deferred road discovery, unbuilt features, guaranteed uninterrupted
background tracking, exact race telemetry, or “flawless” performance.

## Subscription metadata and pre-purchase disclosure

Owner-approved intended US configuration:

- **Pro — monthly or annual auto-renewing subscription**
- **USD 5.99 per month** (`P1M`) or **USD 34.99 per year** (`P1Y`), not one-time unlocks.
- Both grant identical Pro access; verify both actual store product types/durations.
- No free trial or introductory offer has been approved here.
- Live price/currency/tax/offer labels must come from the localized store product,
  not a hard-coded purchase-button price.
- Before purchase: show subscription name, selected monthly/annual duration, localized price,
  auto-renewal/cancellation explanation, Restore Purchases and working Privacy
  Policy and applicable Terms/EULA links.
- Cancellation is managed through the purchasing store and normally ends renewal,
  not the already verified paid access period. Deleting the app/account does not
  cancel the store subscription.
- After expiration, Free's primary bike remains usable; extras stay visible/locked
  and deletable. Active Pro must not retain Free's ride/bike/ad restrictions.
- Choose/approve the applicable EULA. If relying on Apple's standard EULA, verify
  current store requirements rather than representing the draft terms as an
  already adopted custom license.

**All store app/product IDs, entitlement/offering mappings, legal URLs, storefront
prices outside USD and store purchase evidence remain unverified.** Do not reuse
a RevenueCat Test Store app/product as if it were an approved Apple store product.

## Screenshot inventory — real finished build only

Capture using disposable demo accounts and non-sensitive routes/photos. Never
show private home coordinates, real email, push tokens or another rider's content
without permission. Use the exact UI in the submitted binary.

1. Home/Feed: meaningful saved rides and visibility choices.
2. Ride recording: route and clear recording controls while safely stationary.
3. Saved ride detail: truthful statistics and branded image export.
4. Garage: Free's primary bike; separately show actual Pro-all-bikes access only
   from a genuinely entitled demo account.
5. Events: confirmed meeting point, nearby discovery and Going/hosted availability.
6. Profile/Stats: month/season views and participation ranking, no speed contest.
7. Optional paywall screenshot for subscription review after live-store setup.

Consult the **current** [Apple screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications).
They currently require at least one iPhone screenshot in the specified Dynamic
Island medium-display group, with accepted dimensions/scaling listed there.
Do not reuse an outdated fixed “6.9-inch only” checklist. App Store Connect's
current required slots and actual supported devices control what you upload.
This app currently declares `supportsTablet: false`; do not invent iPad support
or submit fake tablet captures. No screenshots were fabricated in preparation.

## Reviewer notes template — complete securely before submission

**App purpose:** Motorcycle ride recording, garage tracking and rider community.
Not a racing app; participation rankings do not rank top speed.

**Account:** Provide a stable, non-personal reviewer account through App Store
Connect's private review details. Supply necessary access instructions there,
not in the repository, support page or a public report. Never request or share
the owner's password. Explain any verification step without requiring reviewer
access to the owner's phone.

**Permissions:** Explain when recording requests foreground/background location
and how pause/finish stops new ride samples. Explain optional nearby location,
photo/camera use for rider/bike media and QR scanning, saving exported PNGs, and
separate notification opt-ins. No microphone access is intended.

**Review routes:** Start/sign in; complete or skip the tour; inspect a demo saved
ride; inspect Garage; inspect a demo event and its confirmed meeting pin; inspect
Profile/Stats; export a non-sensitive ride image. Use disposable data only.

**Background behavior:** The OS can stop tracking, especially after force-quit.
Do not claim Expo Go proves an installed build's background capabilities. Provide
physical-build evidence for the submitted version.

**Billing:** Replace this paragraph with exact configured store product details
only after the separate real-purchases work is verified. Current Test Store
purchasing is disabled; the current build is not ready for purchase review.
Explain restoration and account mapping without giving client-controlled Pro.

**Deletion:** Profile → Privacy → Delete my data, confirmation `DELETE MY DATA`.
Provide a disposable reviewer account for this destructive action. Explain
approved retention/provider behavior and separate subscription cancellation.

**Community safety:** Identify reporting/blocking controls, moderation/filtering
operation and monitored contact after verification.

**Backend:** Use an approved public production URL obtained from deployment
metadata, available throughout review. Never put a `.replit.dev` preview URL here.

## Owner/store fields still needed

- Approved legal publisher/seller and public support email.
- Actual signed bundle ID, App Store app record and correct version/build.
- Approved public privacy/support/terms URLs and accessible in-app legal links.
- Final commercial agreements, real monthly/annual products and subscription screenshots.
- Accurate App Privacy answers, SDK/privacy manifest review and age questionnaire.
- Export-compliance/encryption answers based on the signed build and Apple's
  current guidance, not a guessed exemption.
- Current required screenshot slots, reviewed translations and reviewer access.
- Territory availability and relevant consumer/privacy compliance review.
