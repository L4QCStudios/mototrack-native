import settings from "./settings.json";
import { privacyClauses, termsClauses } from "./clauses";

export const APPLE_STANDARD_EULA_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

export type LegalSection = { id: string; title: string; paragraphs: string[]; bullets?: string[] };
export type LegalDocument = { slug: "privacy" | "terms" | "support"; title: string; description: string; sections: LegalSection[] };

/** English review drafts, not finalized legal advice or an adopted agreement. */
export const legalDocuments: Record<LegalDocument["slug"], LegalDocument> = {
  privacy: {
    slug: "privacy", title: "Privacy Policy",
    description: "How MotoTrack's current features use rider information, and what still needs publisher approval.",
    sections: [
      { id: "publisher", title: "Publisher and policy status", paragraphs: [
        `${settings.operatorName} operates MotoTrack as an individual under the name ${settings.publisherName}, based in ${settings.publisherRegion}, ${settings.publisherCountry}. No separate registered company or LLC is represented. The individual operator is responsible for the app's handling of personal information.`,
        "This is a pre-release English draft from the publisher identified in the Publisher and contact section. Final retention rules, an effective date, and publisher/legal review must be completed before this policy is used for an App Store release.",
        "MotoTrack is a motorcycle ride-recording and community app. It is not an emergency service or a guarantee of road, riding, or navigation safety.",
      ] },
      { id: "information", title: "Information used by the app", paragraphs: [
        "Account and profile features use an authentication-provider account identifier and the information you provide, such as a display name, handle, profile photo, and optional profile details. Authentication is handled through Clerk; your app profile and ride records are associated with your signed-in account.",
        "Ride features use GPS samples and timestamps, ride statistics, ride descriptions and photos, selected motorcycle, and visibility choices. Garage features store motorcycles, mileage, maintenance baselines and service information. Community features store crew connections, cheers, comments, event meeting points, event RSVPs, reports, blocks, and privacy preferences.",
        "An optional private birth date supports the adult check for riders-you-passed discovery. Push features use notification preferences, device push tokens and device timezone check-ins. Server processing also produces operational request, error and job records.",
      ] },
      { id: "audience", title: "Intended audience and age requirements", paragraphs: [
        `The publisher is based in ${settings.publisherCountry} and has selected a minimum account age of ${settings.minimumAccountAge}. This country identifies the publisher; it does not limit event discovery to that country or establish that every country's legal requirements have been satisfied.`,
        "The account-wide minimum age still requires enforcement across registration and sign-in before release. The existing 18-or-over discovery restrictions are separate and are not lowered by this account-age choice. This draft does not claim that all registered accounts have been age-verified.",
        "The publisher must review the handling of younger riders, regional consent and consumer-rights requirements, privacy requests and international data processing before adopting a final policy. Contact the publisher through the support address shown on this page with privacy or age-related concerns.",
      ] },
      { id: "location", title: "Location and background recording", paragraphs: [
        "A ride you deliberately start can continue collecting location while the screen is locked or another app is open, when the installed app has the necessary permissions. Pause or finish the recording to stop recording new ride samples. The operating system can limit or stop background work, including after a force-quit.",
        "Nearby event discovery uses the phone's foreground location rather than an account home region. Event creation lets the host publish an exact confirmed meeting point. Denying location permission does not turn a manually entered note into a verified location.",
        "Rider discovery and group matching use recorded ride information and the applicable consent and privacy controls, not a public live-location broadcast. Location permissions can be changed in system settings; doing so can prevent location-dependent features from working.",
      ] },
      { id: "sharing", title: "Sharing choices and exported copies", paragraphs: [
        "Saved rides can be Public, Crew or Private. Profile information, published events and community actions may be visible to other riders according to the feature and your settings. Privacy zones hide protected route portions from other riders' shared maps and matching; the owner may still retain their own recording.",
        "Riders-you-passed discovery is optional and limited by the adult check. Group membership suggestions require confirmation. Use the app's Privacy controls to review discovery, group tagging, privacy zones and blocked riders.",
        "Downloaded photos, exported ride images and copies shared to other apps are outside MotoTrack's control and cannot be recalled by changing a ride's visibility later. Already displayed information on another device may remain until it refreshes.",
      ] },
      { id: "providers", title: "Service providers and maps", paragraphs: [
        "OpenAI through Replit AI Integrations helps screen selected text and photos submitted for sharing. Inputs are selected shared text and metadata-stripped image copies, not raw GPS routes, contact/birth-date fields, private ride drafts or private garage service notes. Screening can make mistakes and does not guarantee that every displayed field or item was checked. For submissions covered by the controls, unavailable or uncertain screening does not authorize publication; a recorded ride can be kept privately instead. We request store:false, not a guarantee of zero provider retention.",
        "The implementation uses Clerk for authentication, Replit-hosted application/database/storage services, and RevenueCat for subscription integration. Native maps use Apple Maps or Google Maps as applicable; browser meeting maps request OpenStreetMap tiles. Map providers can receive map requests and associated network information. Opening an external map passes the chosen meeting coordinates to that map service. Weather requests send the selected location coordinates to Open-Meteo. Configured push delivery uses Expo's push service and the relevant Apple or Google notification service.",
        "Subscription receipts, payment processing and store transaction records are handled by the relevant app store and RevenueCat, rather than a MotoTrack card-entry form. At this pre-release stage, live-store verification is not complete and the app's Test Store purchasing mode is disabled.",
        "Rewarded advertising is currently disabled; no real advertising network is connected. Before real advertising is enabled, the publisher must review the provider's data collection, consent requirements, SDK declarations, and whether Apple's tracking permission is required, then update these disclosures. This draft does not claim that a future ad provider collects no data or performs no tracking.",
        "Prepared reward recovery can temporarily store original verification callbacks containing opaque request/subject IDs, ad-unit/network/transaction information, timestamps and signatures. This intake is not publicly enabled. The prepared recovery window is at most 48 hours; short leases or stopped cleanup workers delay physical removal until the next run. Pending callbacks are removed with the account. Minimal receipt information can remain without an account link for deduplication. Unverified receipt of a callback does not earn a ride.",
      ] },
      { id: "notifications", title: "Notifications and choices", paragraphs: [
        "Ride encouragement, Garage service alerts and event reminders use separate account opt-ins and supported device notification permissions. Reminder timing can use a device's reported timezone; a device that never reconnects cannot report travel.",
        "You can change app reminder preferences and system notification permission. A preference saved in a browser is not proof that a push notification can reach that browser or a phone.",
      ] },
      { id: "retention", title: "Retention and deletion", paragraphs: [
        "Use Profile → Privacy → Delete my data to initiate the app's account/data deletion flow. Its confirmation text is DELETE MY DATA. This is destructive; back up information you want to keep first. The app also attempts to erase that installation's local ride data; if local cleanup fails, it offers a retry.",
        "The server removes the app account and associated ride/community content through this flow and retains deletion markers to prevent stale authentication from recreating a deleted account. Original report text and reporter identity are removed when that reporter deletes their account; a minimal redacted case can remain so another account's restriction can still be reviewed or reversed. Related moderation receipts are anonymized. Authentication-provider cleanup, storage objects, logs, backups and store transaction records require separate verification; this draft does not promise immediate erasure from every provider or every signed-in device.",
        "Raw GPS and staged-upload cleanup rules exist in the implementation, but scheduling, execution evidence, backup retention, legal retention and final retention periods have not all been approved. These are unresolved release requirements, not a published retention guarantee.",
        "Deleting app data is not a subscription-cancellation instruction to Apple or Google. Manage any store subscription separately through the store account that purchased it.",
      ] },
      { id: "rights", title: "Questions, rights and policy completion", paragraphs: [
        "Contact the publisher using the support email shown on this page for privacy questions. The publisher must finalize the process for access, correction, deletion and other applicable privacy requests, jurisdiction-specific rights, children's privacy, international transfers and service-provider terms before release.",
        "This English draft must receive publisher/legal review and an effective date. Additional legal-language review is required before publishing translated policy versions. It must not be represented as approved while release requirements remain unresolved.",
      ] },
      ...privacyClauses,
    ],
  },
  terms: {
    slug: "terms", title: "Terms of Use",
    description: "Draft riding, community and subscription terms for publisher review before release.",
    sections: [
      { id: "status", title: "Not a finalized agreement", paragraphs: [
        `These proposed service terms are between you and ${settings.operatorName}, an individual operating MotoTrack under the name ${settings.publisherName} in ${settings.publisherRegion}, ${settings.publisherCountry}. No separate registered-company or LLC status is claimed.`,
        "These English terms are a pre-release draft, not a finalized publisher agreement. The publisher and support contact are identified in the Publisher and contact section. The effective date and remaining applicable legal terms require approval before submission. No state-specific governing law or warranty arrangement has been invented for this draft.",
      ] },
      { id: "eligibility", title: "Intended account eligibility", paragraphs: [
        `MotoTrack's intended minimum account age is ${settings.minimumAccountAge}. The account-wide eligibility checks needed to enforce this requirement are not yet in place; this draft is not a representation that registration and sign-in already enforce it.`,
        "Separate features can require an age of 18 or over. A minimum account age of 16 does not grant access to adult-only discovery features or remove existing privacy protections for younger riders.",
      ] },
      { id: "ios-license", title: "iOS application license", paragraphs: [
        "For the planned iOS release, the publisher has selected Apple's Standard End User License Agreement as the application license. Use the Apple standard EULA link on this page to read Apple's current text. It is linked directly rather than copied or modified here.",
        "This selection does not approve the remaining MotoTrack service, community or subscription terms, and does not treat an iOS license as an Android license. The current document remains a draft.",
      ] },
      { id: "safety", title: "Ride safely", paragraphs: [
        "Operate MotoTrack only when it is safe and lawful. Start or adjust recordings while stopped. Obey traffic laws, road closures, licensing and helmet requirements. Do not use the app to race, encourage speeding, or compare dangerous riding behavior.",
        "GPS, maps, ride statistics, weather-related information and maintenance reminders can be incomplete or inaccurate. They do not replace professional maintenance, track instrumentation, safe navigation, emergency services or a rider's judgment.",
      ] },
      { id: "community", title: "Community conduct and your content", paragraphs: [
        "Share only content you have permission to share. Do not post unlawful, threatening, harassing, discriminatory, exploitative or otherwise objectionable material, or expose another person's private location or identity without permission.",
        `Do not post explicit sexual or exploitative content, hate, targeted harassment, threats, scams, unlawful material or another person's private location without permission. Use in-app reporting/blocking or ${settings.supportEmail} for concerns. The operator reviews as available without a guaranteed response time. Contact emergency services, not support email, for immediate danger.`,
        "Selected submissions use automated screening and human review, not a guarantee that all displayed content was checked or is safe. We may hold, limit or remove content, or restrict an account, to enforce these rules, comply with law or protect others. Contact support to question a decision. Clearance does not automatically publish a private ride. Hosts remain responsible for accurate meeting details and lawful events.",
        "Exported images and other external copies may remain available after a post or account is deleted. Review the Privacy Policy and your visibility settings before sharing.",
      ] },
      { id: "plans", title: "Free access and Pro", paragraphs: [
        "The current Free plan provides one usable motorcycle and five qualifying rides per UTC calendar month. Additional motorcycles may remain visible but locked. Existing saved information is not deleted merely because Pro expires. Short rides below the qualifying distance do not consume a free ride.",
        "Active Pro provides all motorcycles unlocked, unlimited rides and no ads, with no additional plan-based restrictions on existing features. Cancelling renewal does not remove access before the verified paid period ends. Expired access relocks extra motorcycles without deleting them; deletion remains available.",
        "Ad-based extra rides are unavailable while real advertising is disabled. Simulated views, client completion buttons and unverified callbacks do not earn credits. Future optional rewarded ads require a separately activated supported integration and applicable consent; credits follow the disclosed qualifying-ride and calendar-month rules.",
      ] },
      { id: "subscription", title: "Intended monthly and annual subscriptions", paragraphs: [
        "The approved intended US launch prices are USD 5.99 per month for monthly Pro or USD 34.99 per year for annual Pro. Both are auto-renewing subscriptions with the same Pro access, not one-time unlocks. Live purchasing is not enabled in this pre-release setup. Once configured, the store's localized purchase screen is the source of truth for the actual price, currency, taxes, period and any offer terms.",
        "Before a real purchase, review the store's confirmation. The selected monthly or annual subscription renews automatically unless cancelled through the purchasing store before its renewal deadline. Manage or cancel an Apple subscription in Apple account subscription settings; Google's equivalent applies to a Google Play purchase.",
        "Restore purchases using the same store account and the intended MotoTrack account once the real-store flow is configured. Store refund and cancellation rules apply. Deleting the app or MotoTrack account does not itself cancel a store subscription.",
        "The release paywall must offer both plan choices and display the selected subscription title, duration, localized price, renewal/cancellation disclosures, restoration, Privacy Policy and applicable Terms/EULA links before asking for payment. These draft pages do not activate billing or replace that requirement.",
      ] },
      { id: "completion", title: "Publisher review still required", paragraphs: [
        "The publisher must finalize content permissions, moderation/enforcement process, acceptable use, eligibility, service availability, liability and consumer-rights provisions with appropriate advice, alongside the selected iOS license. Do not use this draft as a claim that the app is legally approved or store-approved.",
      ] },
      ...termsClauses,
    ],
  },
  support: {
    slug: "support", title: "Support",
    description: "Help with MotoTrack accounts, saved rides, recording, reminders and subscriptions.",
    sections: [
      { id: "contact", title: "Contact and release status", paragraphs: [
        `${settings.operatorName} operates MotoTrack under the name ${settings.publisherName} in ${settings.publisherRegion}, ${settings.publisherCountry}, as an individual rather than a confirmed registered company. Support, privacy requests and community concerns can all be sent to ${settings.supportEmail}.`,
        "MotoTrack is being prepared for release. Contact the publisher using the support email shown on this page for account, recording, privacy or subscription assistance. This page remains a pre-release draft while the policies and release requirements are reviewed. Do not send passwords, authentication codes, payment-card details or precise private ride routes in a support message.",
        "For a support request, include your app version, phone model, operating-system version, approximate time of the problem and a description of what happened. Share screenshots only after removing private information.",
      ] },
      { id: "sync", title: "A ride is saved on this phone but not synced", paragraphs: [
        "Keep the local recording. Sign into the intended account, reconnect to the network, reopen MotoTrack and use the pending ride's retry/sync action. Do not reinstall the app, clear its data or remove an unsynced recording just to troubleshoot. A local backup is not yet an account-synced ride.",
        "Once uploaded, saved rides follow the account across devices. An unsynced recording cannot appear on another phone until it has been uploaded successfully.",
      ] },
      { id: "recording", title: "Recording with the screen locked", paragraphs: [
        "Use an installed app with the required foreground/background location permissions, start a ride while stopped, and keep the phone powered. System battery restrictions and force-quitting can stop background work; MotoTrack cannot promise tracking after the operating system stops it.",
        "Pause or finish a ride to stop recording new samples. If GPS quality is poor, wait for a better signal rather than relying on a questionable speed or distance reading. Physical-phone background, music and battery checks remain required before release.",
      ] },
      { id: "events", title: "Nearby events and reminders", paragraphs: [
        "Nearby follows the phone's current location when permission is available. Hosted and Going events remain available when travelling. Hosts must confirm a meeting pin; typing a city or meeting note alone does not set its coordinates.",
        "Review the separate ride, Garage and event reminder opt-ins and your phone's notification settings. Timezone-based reminders use device check-ins; travel cannot be detected while a device remains offline. Real push arrival requires a configured installed build and delivery service.",
      ] },
      { id: "purchases", title: "Pro and purchases", paragraphs: [
        "The planned Pro subscriptions renew monthly or yearly according to the selected plan. Real purchasing is not active in the current pre-release setup, and Test Store purchasing has been turned off. Do not send payment details to support or pay an external person to unlock Pro.",
        "When official store billing is connected, use the purchasing store account and MotoTrack account for restoration. If a payment completes but access is pending, verify or restore rather than buying repeatedly. Manage renewals, cancellations and refund requests through the purchasing store.",
      ] },
      { id: "privacy", title: "Privacy, reporting and deletion", paragraphs: [
        "Profile → Privacy contains visibility-related controls, privacy zones, blocked riders and Delete my data. Reporting and blocking tools are available from rider/community actions. The publisher must provide a monitored route for urgent moderation and privacy concerns before release.",
        "Account deletion requires typing DELETE MY DATA and permanently removes app data through the deletion flow. Keep any data you need before confirming, and separately cancel a store subscription if applicable. See the draft Privacy Policy for unresolved provider and retention verification.",
      ] },
    ],
  },
};
