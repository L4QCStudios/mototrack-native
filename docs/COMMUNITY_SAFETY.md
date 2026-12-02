# Community safety: implementation and operating boundaries

## Confirmed policy and responsibility

The publisher approved rules against explicit sexual content, hate/harassment,
threats, scams, illegal content and exposing another person's private location.
Automatic screening with human review and OpenAI processing were approved.
The publisher reviews as available, with no guaranteed schedule or response deadline.
Do not advertise a staffed team or a response-time guarantee.

Public support remains the publisher's previously supplied contact in legal settings.
The documents remain pre-release drafts; this implementation does not approve legal
terms, settle retention or constitute App Store approval.

## Before sharing

- Shared ride titles/notes/road-condition text, comments, selected profile text,
  event descriptions/meeting text, motorcycle display details and group names
  use a curated allowlist. Images are uploaded, owned, still JPEG/PNG/WebP copies,
  normalized to JPEG without EXIF/GPS/XMP/IPTC metadata before processing.
- Raw GPS samples, routes, start/end labels, authentication/contact/birth-date
  fields, private ride drafts and garage service notes are not screening input.
- No arbitrary external image URL is fetched. External/unreadable photos require
  replacement; a moderator cannot approve an unviewable or external image.
  Photos linked to a different private/deleted ride cannot be reused for screening;
  an explicit separate upload is required to respect existing photo privacy.
- Provider failure, malformed/uncertain decisions and capacity exhaustion do not
  authorize sharing. Requests are bounded per account and concurrent provider
  calls per server process. This is not a distributed billing-budget guarantee.
- A ride that cannot clear screening is saved privately with a review reference;
  validated recording data remains attached. Other submissions return an explicit
  failure and do not write live content. Ownership/input/quota failures remain
  explicit and the local recording/outbox must be retained for retry.
- Human approval clears a fingerprint, not an audience. The owner must explicitly
  resubmit/re-share; approval never publishes a private recording automatically.
  A late automated result cannot replace a human decision.
- Comments written on private rides remain author-only after audience expansion.
  Legacy comments with no evidence are quarantined when a private ride is shared.
  Ordinary edits and ignored relationship-only updates do not publish those
  retained comments. Comment parent/author fields are immutable before preflight.
  Private comment screening uses one trusted audience snapshot, not a later
  independent lookup. Comment creates/edits lock and revalidate that parent at
  commit; ride edits revalidate their effective audience. A changed context
  returns a retryable conflict instead of committing unscreened shared content.
  Existing public legacy content is not retrospectively certified by this change.

## Human review and access

Moderator membership is a separate server-owned database grant, not a client
flag, Pro entitlement, email match, first-account default or public API mutation.
The owner confirmed the exact app friend code and the matching development
account was explicitly granted reviewer access. The database membership was
verified. Do not grant another account because its name looks similar.

An explicit workspace-only grant command accepts a confirmed handle or friend code:

    pnpm --filter @workspace/scripts exec tsx grant-community-reviewer.ts <confirmed-handle-or-friend-code>

The script requires an existing unique app account and records a grant receipt.
Do not publish credentials, identity records or a role-management endpoint.
Development membership does not imply production membership.

The Profile entry and /moderation are available only to authorized reviewers.
The server checks membership independently on every list, photo and decision.
Reviewers see report reasons and minimal public previews, not reporter identity,
contact details, birth dates or route geometry. Held-content photo previews are
authenticated, metadata-stripped and limited to the author or reviewer.

Decisions require written reasons, current versions and retry-safe request keys.
Self-review is prohibited. Restrict/restore changes public sharing, not ownership
or deletion. Restriction hides affected public content, profile/media and discovery
and cancels pending social pushes; restore does not publish held/private content.
Already delivered notifications or external copies cannot be recalled.

Reports have confirmed receipts and duplicate-open-report protection. Deleting a
reporter removes their identity and original text, but keeps the minimal case
needed to restore a restricted account. Deleting the content owner removes owned
screening cases; related audit receipts are anonymized before cascading deletion.

## Verification and remaining launch gates

- Isolated API fixtures cover access denial, private recording retention,
  curated provider input, photo ownership/metadata, idempotent review, stale
  decisions, late-result races, duplicate reports, restriction/restore,
  private comments, deletion and concurrent account budgets.
- One real OpenAI request cleared a synthetic benign sample. This verifies
  connectivity, not perfect classification or all policy/language cases.
- General regression fixtures use an explicit test-only approval adapter because
  their historic fake image bytes/URLs are not legitimate shared images.
  Community safety tests reset that adapter and exercise the real boundaries.
  Production builds do not import the fixture bootstrap.
- Browser verification confirmed sign-in, ordinary-user denial and the shared
  content disclosure. The real owner's moderator workflow is still unverified.
- Final package typechecks passed. The combined regression run passed 556 of
  558 checks; the two failures were missing disclosure-component test stubs.
  Those stubs were repaired and the complete four-check affected file passed.
  No production behavior was changed to satisfy those tests.
- Subsequent publication-boundary hardening passed all 18 focused safety checks,
  including real HTTP publication interleavings against private notes and comment
  creates/edits, plus 44 existing privacy, saving and allowance regression checks.
- A final fresh, signed-out browser reached the complete Home screen after
  approximately 13 seconds of development bundling with no uncaught errors.
  Earlier short captures showed navigation before the page content. This is
  not an installed-build launch-speed measurement.
- Before public release: authorize the confirmed owner in the production
  environment, operate an end-to-end review with that account, review existing
  public legacy content, approve policies/provider retention and finalize notices
  in supported languages. All 35 catalogs include the new draft wording, but
  native-speaker approval is not established. Do not mark launch evidence as
  verified prematurely.
- Native review/photo rendering and physical-phone behavior are not established
  by API fixtures or a browser check.
