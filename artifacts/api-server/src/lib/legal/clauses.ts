import settings from "./settings.json";
import type { LegalSection } from "./content";

// Proposed English clauses for publisher/legal review, not an adopted agreement.
export const privacyClauses: LegalSection[] = [
  { id: "purposes", title: "Purposes and applicable legal grounds", paragraphs: [
    "We use account and ride information to provide the features you request, synchronize saved information, administer subscriptions and provide support. Optional permissions, discovery choices and notification opt-ins enable the corresponding optional features. Limited information is also used to prevent misuse, investigate reports, secure the service and comply with legal obligations.",
    "Where a law requires a processing basis, we rely as applicable on providing the service you request, consent for optional processing, legitimate interests in operating and protecting the community, or legal obligations. Declining optional permissions can prevent affected features from working. Installation alone is not consent to every optional use.",
  ] },
  { id: "rights-process", title: "Requesting access, correction or deletion", paragraphs: [
    `Send privacy requests to ${settings.privacyEmail}. Depending on your location and applicable law, you may have rights to access, correct, export or delete information, withdraw consent, object to or restrict processing, and complain to your local data-protection authority. These rights can have legal exceptions.`,
    "We will verify requests proportionately and respond within the time required by applicable law. Describe the type of request and enough account information to locate it safely; do not send passwords, payment details or identity documents in your first email. Rights requests do not require Pro. Withdrawing consent does not undo processing that was lawful before withdrawal.",
  ] },
  { id: "storage-security", title: "Storage, international processing and security", paragraphs: [
    "The operator and the service providers identified above may process information outside your country, including in the United States. Applicable transfer safeguards and local rights need review for the countries where the service is offered. This draft does not claim that every provider contract or international transfer has already received legal approval.",
    "The app uses authenticated account access, server-side sharing controls and secure network connections for supported services. No app, network or storage system is completely secure. Protect your sign-in methods, use available two-step authentication, and avoid putting private addresses or another person's location in public text, photos or event meeting points.",
    "Necessary information may be disclosed to service providers for their stated functions, to comply with applicable law or valid legal process, to protect rights and safety, or in a lawful transfer of the service with appropriate notice. Public content is also disclosed to the audience you choose.",
  ] },
  { id: "browser-children-changes", title: "Browser storage, younger users and changes", paragraphs: [
    "Browser/device storage supports sign-in sessions, language/preferences, ride drafts and synchronization. Unsynced drafts can remain on their original device. Ad delivery and ad tracking are currently disabled; this does not mean authentication, map or other providers receive no technical information. Review their notices too.",
    "MotoTrack is not intended for people under 16 or below a higher minimum required for their use under applicable law. We do not claim that every account has been age-verified. Contact the privacy address if an ineligible child has provided information so we can investigate and take appropriate removal or restriction measures. Adult-only discovery retains its separate 18-or-over requirement.",
    "An adopted policy will identify its version/effective date. Material changes will receive appropriate notice and any consent or advance notice required by applicable law. Translating app controls does not mean this English policy has an approved legal translation.",
  ] },
];

export const termsClauses: LegalSection[] = [
  { id: "accounts", title: "Accounts and responsibility", paragraphs: [
    "Provide accurate information, use only accounts you are authorized to use, keep sign-in methods secure and report suspected misuse. You remain responsible for your content, sharing choices and lawful conduct. No account feature authorizes dangerous riding or access to another person's private information.",
    "Do not impersonate people, manipulate reporting or reward systems, distribute malware, attempt unauthorized access, scrape private information or interfere with the service. This does not restrict activity that applicable law expressly permits despite a contractual restriction.",
  ] },
  { id: "ownership", title: "Your content and the application", paragraphs: [
    "You retain your rights in submitted rides, photos, text and other content. You give the operator non-exclusive permission to host, store, reproduce and process that content only as needed to provide and protect the service, carry out your sharing/export choices and comply with law. You must have the rights and permissions needed for your submissions.",
    "This permission does not make private routes public or authorize unrelated commercial use of private content. It ends when content is removed except for necessary lawful retention and copies already shared outside our control. The Privacy Policy, your sharing choices and applicable rights still apply.",
    "Operator-owned code, branding and materials remain the operator's or its licensors' property. Subject to these terms and store rules, you receive limited personal permission to use the app lawfully. Apple's standard EULA applies to the selected iOS application license; it does not create an Android license by implication or remove mandatory consumer rights.",
  ] },
  { id: "availability", title: "Availability, suspension and ending use", paragraphs: [
    "You may stop using the app and request account deletion through its controls. Cancel any store subscription separately. We may change, interrupt or discontinue features, or restrict access for a material violation or security/legal need, subject to applicable law and required notice or remedies. Uninterrupted availability and recovery of every unsynced recording are not promised.",
    "Pro expiry does not itself delete saved rides or motorcycles. Free-plan access limits can return after the verified paid period ends. Safety, legal, consent and account-security rules apply to every account, including Pro.",
  ] },
  { id: "responsibility", title: "Disclaimers subject to mandatory rights", paragraphs: [
    "To the extent applicable law permits, the service is provided as available without additional promises of accuracy, fitness for a particular purpose or uninterrupted operation. GPS estimates, peak speeds, maps, weather, events and maintenance reminders are not professional track timing, mechanical inspection, emergency assistance or a guarantee of safety.",
    "To the extent applicable law permits, the operator is not responsible for indirect or consequential losses arising from use of the service. We do not exclude liability or remedies that cannot lawfully be excluded, including applicable consumer guarantees, fraud, intentional misconduct, or death/personal injury where exclusion is prohibited. This draft does not impose a fixed dollar liability cap, mandatory arbitration or a class-action waiver.",
  ] },
  { id: "law-changes", title: "Applicable law, questions and changes", paragraphs: [
    `These proposed terms use Utah law except where another law or mandatory consumer protection applies. They do not require giving up a court or regulator available under mandatory local law. Contact ${settings.supportEmail} about these terms or a non-emergency concern.`,
    "Material changes will identify a new version/effective date and receive appropriate notice, including any advance notice or consent required by applicable law. If a provision cannot be enforced, the rest applies only to the extent lawful. Nothing here is an App Store approval or a legal opinion.",
  ] },
];
