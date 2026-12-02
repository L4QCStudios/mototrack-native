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

The approved intended live Pro prices are USD 34.99 per year and USD 5.99 per month, both auto-renewing options for the same Pro access. The user's first annual price approval was Test Store only; they subsequently confirmed the annual live price and explicitly added the monthly option.

**Why:** The user confirmed 34.99 in the live-subscription setup and then asked for "the yearly subscription ... $34.99/yr" and "a monthly subscription at $5.99/mo."

**How to apply:** Configure both monthly and annual packages in the current offering, attached to the same Pro entitlement. Use the approved US prices when configuring real store products; derive displayed, localized prices from the store rather than hardcoding the paywall. Keep activation separate from price approval and obtain store configuration and approval before enabling real purchases.

Preserve the store's formatted currency price when translating the Pro interface.
Do not choose billing currency from language or GPS or perform app-side FX.

**Why:** The user explicitly wants worldwide riders to see local Pro prices.
The displayed price must agree with native checkout, whose currency follows the
customer's store country rather than a translation setting or travel location.

**How to apply:** Use each package's localized `priceString` unchanged, including
decimal separators, currency symbols and bidirectional marks. Verify actual
storefront quotes when live billing becomes available; sample currency strings
and Test Store products do not establish production currency coverage.

Purchased Pro must be an auto-renewing monthly or yearly subscription, not a one-time unlock.

**Why:** The user asked for "a recurrent yearly payment, not just a single one-time payment," and later added the monthly subscription option.

**How to apply:** Preserve both recurring options when configuring live stores, explain renewal and cancellation clearly, and distinguish accelerated Test Store renewals from real billing. This requirement does not authorize enabling live charges.

## Transition to store release

The user said, "stop all test purchases" and "Make everything official and app
store ready. I'm moving forward with it."

**Why:** The user is ending the MotoTrack Test Store phase and wants a real
store release, not another simulated paywall.

**How to apply:** Keep the app's Test Store purchase mode disabled rather than
silently re-enabling it during release work. Distinguish that simulation from
Apple/Google sandbox validation needed for real-store integration. Use the
confirmed intended live prices above and verify developer-account approval.
Do not claim store readiness from
changing a mode flag, or delete rider data or purchase history as cleanup.
