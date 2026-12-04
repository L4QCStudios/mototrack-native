# MotoTrack Pro: archived Test Store setup

> **Test purchasing is disabled at the owner's request. Do not run the historical
> checkout steps below, re-enable Test Store mode, or seed new test entitlements
> as part of release preparation.** The owner has separately approved an intended
> live USD 34.99/year auto-renewing subscription. Real-store activation remains
> blocked on store approval, catalog setup and production integration.
>
> Current submission materials and blockers: `docs/release/README.md`.
> Historical Test Store configuration is not proof that production purchasing works.

## Current approved release plans

- **Monthly Pro: USD 5.99/month**, recurring.
- **Annual Pro: USD 34.99/year**, recurring.
- Both packages belong in the current offering and grant the same existing Pro
  entitlement; billing duration must not change Pro features.
- The inactive RevenueCat catalog has been verified with both prices. This does
  not configure or approve the actual Apple/Google products. Test checkout stays off.
- The current purchase UI/provider is annual-only. The separately queued
  real-store integration must add both plan choices, using localized prices from
  RevenueCat, and verify monthly as well as yearly renewal/restore/expiry.

MotoTrack's existing upgrade screen purchases the current offering's annual
package. RevenueCat supplies the product title, price and subscription period.
The approved test subscription is USD 34.99 per year. This does **not** enable
real store billing.

## Historical checkout procedure — not active

1. Sign in with a free test account. The owner's manually granted Pro account
   already has access, so it will not show the upgrade button.
2. Open the existing upgrade screen and check the annual price and **Test Store**
   label.
3. Tap **Go Pro**, then cancel the confirmation. Access must remain free.
4. Try again, continue, and choose the successful purchase in RevenueCat's test
   checkout. No real payment is taken.
5. The screen must show **Pro active** only after the server verifies RevenueCat.
   All bikes become usable, ride limits no longer apply, and ads disappear.
6. Reload, or sign into the same account on another test device. Pro should
   follow the account. **Restore purchases** rechecks ownership and entitlement.
7. Sign into a different free account. It must not inherit the first account's
   entitlement.

Purchases and restoration are disabled while recording or paused. Cancelling a
purchase never grants access. If verification is delayed, use **Verify Pro
access** or **Restore purchases**, rather than buying again.

Expired or revoked test access relocks extra bikes without deleting information.
Turning off renewal alone does not end access before the verified term expires.
The server periodically rechecks RevenueCat for accounts with test entitlements.

## Configuration and safety

- Catalog inspection: `pnpm --filter @workspace/scripts exec tsx src/inspectRevenueCat.ts`
- Idempotent initial setup: `pnpm --filter @workspace/scripts exec tsx src/seedRevenueCat.ts`
- Focused automated checks: `pnpm --filter @workspace/scripts run test:billing`
- `REVENUECAT_PROJECT_ID`, `REVENUECAT_TEST_STORE_APP_ID`,
  `REVENUECAT_ENTITLEMENT_ID` and `REVENUECAT_ENTITLEMENT_IDENTIFIER` select
  RevenueCat resources. Products are not duplicated in the local database.
- `EXPO_PUBLIC_REVENUECAT_TEST_API_KEY` is a public SDK key, not a server secret.
  Connector credentials remain server-side.
- The historical setup used `MOTOTRACK_BILLING_MODE=test` in development.
  The owner's current setting is **disabled**; do not restore that historical value.
  A production server refuses Test Store purchases and ignores test-granted Pro,
  even if someone mistakenly copies the test mode setting into production.
- Existing manually granted Pro access is preserved.
- The sample annual product was replaced only after confirming no test
  customers existed. The setup script refuses to replace used sample products.

## Before real purchases

### Local currency is supplied by the store

Pro price labels must use the selected package's `product.priceString` verbatim.
RevenueCat obtains this formatted amount and currency from the store. Do not
convert the USD base price with exchange rates, replace its currency symbol,
or infer a charge currency from app language, profile region or GPS.

For example, a Canadian storefront normally supplies CAD and Italy's storefront
EUR; African countries have different supported billing currencies (South Africa
uses ZAR). Travelling or selecting another language does not change a customer's
storefront automatically. The displayed price must match the actual checkout,
even when the phone language and store country differ.

The existing annual UI follows this rule. The disabled build does not fall back
to a USD quote. The monthly selector and real-store activation remain pending;
both plan prices must come from their respective SDK products when integrated.
USD 5.99/month and USD 34.99/year are approved US base prices, not worldwide
numeric prices.

Verification:

```sh
pnpm --filter @workspace/scripts run test:pro-pricing
pnpm --filter @workspace/scripts exec tsx src/checkRevenueCatLocalizedPricing.ts
```

The compiled UI tests exercise sample CAD, EUR, ZAR, NGN, KES, JPY and EGP price
strings across all app-language catalogs. They are not live store prices.
The read-only catalog inspection does not initialize billing or enable purchases.
Before release, verify monthly/yearly SDK quotes and matching native checkout
in the supported storefronts. A catalog listing, Expo Go preview or mocked price
does not establish live localized billing.

After Apple and Google verification, configure the actual store apps, agreements,
products and credentials. Live platform-key selection, real-store server
verification, lifecycle webhooks, restore/transfer policy and store sandbox
testing remain a separate activation step. Do not simply enable the test key in
production. Expo Go/Test Store checks do not prove Apple or Google billing.

The rewarded-ad control is still a clearly labelled simulation. RevenueCat does
not supply advertisements; real ads and verified rewards require separate work
before release.
