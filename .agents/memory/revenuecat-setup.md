---
name: RevenueCat account and setup distinction
description: The user's external account must not be mistaken for configured purchases.
---

The user created an account directly on RevenueCat's website and says they created a MotoTrack project before connecting Replit. A connected project with the same name must not be assumed to be their original project. Account or project creation alone does not prove products, entitlements, offerings or store connections are configured.

**Why:** The user initially clarified that only their account existed, and later said, "I made a mototrack project first," while expressing uncertainty about which project was connected.

**How to apply:** Compare the app's configured project ID with the project the user is viewing before changing connections or catalogs. Do not rely on matching project names or assume a separate setup is automatically linked. Preserve MotoTrack's current upgrade design when connecting purchases. Use secure configuration for credentials, not chat.

Connection setup can provision a sample catalog even when the user has not configured products. Sample prices are not approved MotoTrack pricing.

**Why:** After connection, the catalog already contained linked monthly and annual test subscriptions, and the annual sample price differed from the existing MotoTrack specification.

**How to apply:** Inspect and reuse matching entitlements and packages instead of duplicating them. Confirm a price mismatch before changing product associations; Test Store prices cannot be edited.

The user approved USD 34.99 per year in answer to the **annual test price** question. This was not authorization to enable real charges.

**Why:** Store verification was pending, and the choice was explicitly presented as Test Store pricing with live store pricing configured separately.

**How to apply:** Keep test purchases clearly labelled and separate from live billing activation. Obtain the necessary store configuration and approval before enabling real purchases; do not treat the test-price answer as launch approval.
