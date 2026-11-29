---
name: RevenueCat account and setup distinction
description: The user's external account must not be mistaken for configured purchases.
---

The user created an account directly on RevenueCat's website and a MotoTrack project before connecting Replit. Comparing their dashboard URL with the app's API configuration confirmed this is the same project, not a separate replacement. Account or project creation alone does not prove products, entitlements, offerings or store connections are configured.

**Why:** The user said, "I made a mototrack project first," and supplied its dashboard URL to resolve uncertainty about which project was connected.

**How to apply:** Preserve the existing project and catalog unless a change is requested. When comparing identifiers, the dashboard URL uses the ID without the API's `proj` prefix; do not mistake that formatting difference for a second project. Do not rely on matching names alone. Preserve MotoTrack's current upgrade design when connecting purchases. Use secure configuration for credentials, not chat.

Connection setup can provision a sample catalog even when the user has not configured products. Sample prices are not approved MotoTrack pricing.

**Why:** After connection, the catalog already contained linked monthly and annual test subscriptions, and the annual sample price differed from the existing MotoTrack specification.

**How to apply:** Inspect and reuse matching entitlements and packages instead of duplicating them. Confirm a price mismatch before changing product associations; Test Store prices cannot be edited.

The user approved USD 34.99 per year in answer to the **annual test price** question. This was not authorization to enable real charges.

**Why:** Store verification was pending, and the choice was explicitly presented as Test Store pricing with live store pricing configured separately.

**How to apply:** Keep test purchases clearly labelled and separate from live billing activation. Obtain the necessary store configuration and approval before enabling real purchases; do not treat the test-price answer as launch approval.

Purchased Pro must be an auto-renewing yearly subscription, not a one-time unlock.

**Why:** The user explicitly asked that active Pro be "a recurrent yearly payment, not just a single one-time payment."

**How to apply:** Preserve annual recurring subscription products when configuring live stores, explain renewal and cancellation clearly, and distinguish accelerated Test Store renewals from real annual billing. This requirement does not authorize enabling live charges.

## Transition to store release

The user said, "stop all test purchases" and "Make everything official and app
store ready. I'm moving forward with it."

**Why:** The user is ending the MotoTrack Test Store phase and wants a real
store release, not another simulated paywall.

**How to apply:** Keep the app's Test Store purchase mode disabled rather than
silently re-enabling it during release work. Distinguish that simulation from
Apple/Google sandbox validation needed for real-store integration. Confirm live
annual pricing and developer-account approval; the earlier test-price approval
alone still does not establish live pricing. Do not claim store readiness from
changing a mode flag, or delete rider data or purchase history as cleanup.
