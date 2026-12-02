# MotoTrack policy review requirements

## English wording approved; final adoption remains pending

The owner approved the English wording only. The approval is recorded against
the exact content hash in the legal settings; changing that content requires a
new wording review. This does not approve retention, confirm operational claims,
adopt final policies, approve translations, set an effective date, authorize
publishing or enable purchases. The documents remain pre-release drafts.

## Prepared for the current publisher review

The owner has confirmed an individual operator using a studio name, Utah as the
state of operation, and the support address for privacy requests too. Public
settings/pages now distinguish that individual from a registered company. English
drafts include proposed rights-request, content-license, service, consumer-rights
and Utah-law clauses. Actual retention/provider deletion, age-enforcement evidence,
publisher approval, an effective date and permanent public hosting remain release
requirements. No legal approval or deployment is implied.

## Confirmed by the owner

The public publisher name and monitored support email are configured in
`artifacts/api-server/src/lib/legal/settings.json`. The owner supplied them for
publication. All three draft documents display the same details; the Support
contact opens an email composer without including account identifiers, ride
routes or other private data.

The owner also confirmed:

- Publisher country: United States of America; state of operation: Utah.
  Utah governing law is proposed in the English draft subject to mandatory
  local consumer protections. Its wording is approved, but this does not adopt
  final terms or choose an exclusive venue.
- Intended minimum account age: 16. This does not lower existing 18+ discovery
  restrictions or establish that an account-wide age gate is implemented.
- iOS application license: Apple's standard EULA. The Terms draft links to
  Apple's official hosted agreement rather than copying or modifying it.

The intended subscriptions remain USD 5.99/month and USD 34.99/year, both
auto-renewing with the same Pro access. Contact confirmation does not authorize
charges, enable Test Store purchases or approve an agreement.

## Review copies

The current English drafts are served without an app login at:

- `/api/legal/privacy`
- `/api/legal/terms`
- `/api/legal/support`

These are route paths, not production URLs. Deployment metadata currently
reports no published deployment. Local review copies must retain the draft
notice and must not be submitted as approved policies.

## What the implementation establishes

| Area | Observed implementation | Not established by this review |
| --- | --- | --- |
| Account age | Registration offers email/password and Google sign-in without a mandatory app-wide age check. Existing private birth-date controls limit adult-only discovery. | Enforcement of the owner's selected 16+ account minimum across account creation, sign-in and server access. |
| App account deletion | The authenticated, confirmed deletion command removes the app account, associated rides, motorcycles, owned media and community records in a transaction. | End-to-end production deletion, backup expiration, every provider's retention rules or local copies on other phones. |
| Authentication deletion | A deletion marker prevents stale authentication from recreating the app account. A worker queues Clerk account deletion and retries failures. | Successful production worker operation or a guaranteed completion deadline. |
| Raw GPS | Cleanup code uses a 90-day raw-GPS retention window. | A production-enforced deadline or deletion of all derived routes and exported copies after 90 days. |
| Local recordings | The initiating device attempts cleanup and offers a retry on failure. | Remote erasure of unsynced data on offline devices or external copies in other apps. |
| Advertising | Real rewarded advertising is disabled. | Provider consent, tracking classification or disclosures for an SDK that is not yet active. |
| Subscriptions | Intended monthly/yearly prices and access rules are documented; Test Store purchasing stays disabled. | Live store catalog, restoration, renewal, cancellation, refunds or real receipt processing. |
| Support | The owner's supplied address is displayed as the public contact. | An independently tested mailbox, response staffing or a guaranteed response deadline. |

Do not turn the right-hand column into an assurance merely because the owner
has supplied a name, email address or general approval to prepare the app.

## Decisions and evidence still needed

1. **Audience implementation and regional handling.** Enforce the confirmed
   minimum age of 16 across email registration, social sign-in and authenticated
   server access before claiming it is operational. Preserve account-deletion
   access, existing data and stronger adult-only discovery protections. Review
   minors' handling and intended launch territories. The country supplied does
   not establish state-specific governing law or international legal compliance.
2. **Remaining terms.** Use the selected Apple standard EULA for the iOS license
   and review the remaining service/content permissions, acceptable use,
   consumer rights, liability and dispute provisions. Do not silently choose a
   court venue or extend Apple's iOS license to Android.
3. **Retention and rights requests.** Approve actual retention for account data,
   saved routes/media, raw GPS, staged uploads, reports, logs, deletion markers,
   transaction records and backups. Verify provider/scheduler behavior before
   promising a time limit. Confirm how the published support contact handles
   access, correction and deletion requests.
4. **Community operations.** Coordinate the approved moderation disclosures
   with the existing community-safety work. Reporting controls do not prove
   that reports are reviewed or establish a response commitment.
5. **Adoption and language review.** Review the exact final documents, provide
   an effective date and record approval. English drafts are not approved
   translations for the app's other supported languages.
6. **Public hosting and app links.** After separately authorized publishing,
   obtain the actual production URL from deployment metadata and verify the
   three approved documents load over HTTPS without login. Then finalize
   localized in-app links and the separate live-paywall/store metadata links.

## Release safeguards

Keep the document status, final review status, retention approval and effective date
unapproved until the required review is complete. English wording approval is
separate and must never satisfy the final policy release gate. A contact-only edit must not
satisfy the legal release gate. Draft pages, login screens and a development
preview URL must not count as approved public policies.

Verification commands:

```sh
pnpm test:release
pnpm check:release
```

The first checks the safeguards. The second must continue reporting unresolved
release requirements; passing the tests is not a legal or store signoff.
