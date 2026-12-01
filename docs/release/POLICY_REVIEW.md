# MotoTrack policy review requirements

## Confirmed by the owner

The public publisher name and monitored support email are configured in
`artifacts/api-server/src/lib/legal/settings.json`. The owner supplied them for
publication. All three draft documents display the same details; the Support
contact opens an email composer without including account identifiers, ride
routes or other private data.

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

1. **Publisher jurisdiction and intended audience.** Confirm the publisher's
   country/state or province, minimum account age, children's handling and
   intended launch territories. The feature-specific adult discovery check does
   not establish an app-wide age requirement or international legal compliance.
2. **Applicable terms and EULA.** Choose the iOS license approach and review
   content permissions, acceptable use, consumer rights, liability and dispute
   provisions. Do not silently choose a jurisdiction or adopt a custom EULA.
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

Keep the document status, review status, retention approval and effective date
unapproved until the required review is complete. A contact-only edit must not
satisfy the legal release gate. Draft pages, login screens and a development
preview URL must not count as approved public policies.

Verification commands:

```sh
pnpm test:release
pnpm check:release
```

The first checks the safeguards. The second must continue reporting unresolved
release requirements; passing the tests is not a legal or store signoff.
