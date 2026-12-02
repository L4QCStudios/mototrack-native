---
name: Community safety decisions
description: Approved screening scope, real human-review responsibility and privacy-preserving publication.
---
The owner approved automatic OpenAI screening with human review for shared
content under rules against explicit sexual content, hate/harassment, threats,
scams, illegal content and exposing another person's private location.

**Why:** These are the publisher's approved community rules, not a policy chosen
by an automated classifier.

**How to apply:** Process only deliberately shared text and normalized photo
copies. Never broaden screening to raw GPS/routes, contact/birth information,
private ride drafts or garage service notes without a new purpose and approval.

The owner reviews as available, without a guaranteed schedule.

**Why:** The owner explicitly could not guarantee review frequency.

**How to apply:** Do not invent staffing or a response deadline. Resolve an
explicitly confirmed moderator account per environment; never authorize the first
account, a similar name, a Pro subscriber or a development identity in production.

Failed screening must not discard a recording or later publish it automatically.

**Why:** Retaining the ride and respecting the rider's current sharing choice
are separate requirements from clearing its content for sharing.

**How to apply:** Preserve the recording privately, make the outcome explicit,
and require an explicit share action after clearance. Keep restrictions
reversible even if the original reporter deletes their account.

Screening eligibility is part of the publication boundary, not just the text or
photo payload. Editing a retained private comment is not a new sharing action.

**Why:** An owned private parent supplied for a public comment, or a concurrent
private-to-public change, can otherwise skip screening and still write public
content even when a text/photo comparison passes.

**How to apply:** Normalize immutable relationships before screening, derive
privacy only from trusted snapshots, and revalidate effective audience and
parent/private-marker context under commit locks. Keep network screening outside
those locks and test real interleavings. Never trust a client private marker or
clear a retained private comment's marker as a side effect of an ordinary edit.
