import { mkdir, writeFile } from "node:fs/promises";
import {
  attachProductsToEntitlement, attachProductsToPackage, createProduct, deleteProduct,
  detachProductsFromPackage, listApps, listAppPublicApiKeys, listCustomers, listEntitlements,
  listOfferings, listPackages, listProducts, updateOffering,
} from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient } from "./revenuecat-client";

// Standalone, idempotent catalog setup. Never import this script into the server.
const projectId = process.env.REVENUECAT_PROJECT_ID;
if (!projectId) throw new Error("REVENUECAT_PROJECT_ID is required.");
const client = getUncachableRevenueCatClient();
const base = { client, path: { project_id: projectId }, throwOnError: true as const };
const [apps, products, entitlements, offerings] = await Promise.all([
  listApps(base), listProducts({ ...base, query: { limit: 100 } }),
  listEntitlements(base), listOfferings(base),
]);
if ([apps.data, products.data, entitlements.data, offerings.data].some(x => x.next_page))
  throw new Error("Catalog pagination requires review before changing product links.");
const app = apps.data.items.find(x => x.type === "test_store");
const entitlement = entitlements.data.items.find(x => x.lookup_key === "mototrack_pro");
const offering = offerings.data.items.find(x => x.is_current && x.lookup_key === "default");
if (!app || !entitlement || !offering) throw new Error("Expected MotoTrack test catalog was not found.");
const packages = await listPackages({ ...base, path: { ...base.path, offering_id: offering.id }, query: { expand: ["items.product"] } });
const annual = packages.data.items.find(x => x.lookup_key === "$rc_annual");
if (!annual || packages.data.next_page) throw new Error("Expected annual package was not found.");
const identifier = "mototrack_pro_annual_usd_3499";
const oldProducts = annual.products?.items.map(x => x.product).filter(x => x.app_id === app.id && x.store_identifier !== identifier) ?? [];
if (oldProducts.length) {
  // Never delete a product used by customers, even in the Test Store.
  const customers = await listCustomers({ ...base, query: { limit: 1 } });
  if (customers.data.items.length || customers.data.next_page)
    throw new Error("Existing test customers require manual review before replacing sample products.");
}
let product = products.data.items.find(x => x.app_id === app.id && x.store_identifier === identifier);
if (!product) {
  product = (await createProduct({ ...base, body: {
    app_id: app.id, store_identifier: identifier, type: "subscription",
    display_name: "MotoTrack Pro Annual USD 34.99", title: "MotoTrack Pro Annual",
    subscription: { duration: "P1Y" },
  } })).data;
}
const prices = [{ amount_micros: 34_990_000, currency: "USD" }];
const priceResult = await client.post({
  url: "/projects/{project_id}/products/{product_id}/test_store_prices",
  path: { project_id: projectId, product_id: product.id }, body: { prices },
});
if (priceResult.error && (typeof priceResult.error !== "object" || !("type" in priceResult.error) || priceResult.error.type !== "resource_already_exists"))
  throw new Error("Could not set annual test pricing.");
const existingPrices = await client.get<Array<{ currency: string; amount_micros: number }>>({
  url: "/projects/{project_id}/products/{product_id}/test_store_prices",
  path: { project_id: projectId, product_id: product.id },
});
if (existingPrices.error || !existingPrices.data?.some(x => x.currency === "USD" && x.amount_micros === 34_990_000))
  throw new Error("Annual test pricing does not match the approved amount.");
await attachProductsToEntitlement({ ...base, path: { ...base.path, entitlement_id: entitlement.id }, body: { product_ids: [product.id] } });
for (const old of oldProducts)
  await detachProductsFromPackage({ ...base, path: { ...base.path, package_id: annual.id }, body: { product_ids: [old.id] } });
if (!annual.products?.items.some(x => x.product.id === product!.id))
  await attachProductsToPackage({ ...base, path: { ...base.path, package_id: annual.id }, body: { products: [{ product_id: product.id, eligibility_criteria: "all" }] } });
await updateOffering({ ...base, path: { ...base.path, offering_id: offering.id }, body: { is_current: true } });
// Retire only the verified-unused samples after the replacement is fully linked.
for (const old of oldProducts)
  await deleteProduct({ ...base, path: { ...base.path, product_id: old.id } });
const keys = await listAppPublicApiKeys({ ...base, path: { ...base.path, app_id: app.id } });
const key = keys.data.items.find(x => x.key.startsWith("test_"));
if (!key) throw new Error("A Test Store public SDK key was not found.");
const outputDir = new URL("../../generated-artifacts/", import.meta.url);
await mkdir(outputDir, { recursive: true });
await writeFile(new URL("revenuecat-public-config.json", outputDir), JSON.stringify({
  EXPO_PUBLIC_REVENUECAT_TEST_API_KEY: key.key,
  REVENUECAT_TEST_STORE_APP_ID: app.id,
}));
console.log("Verified the current annual test package at USD 34.99, linked to MotoTrack Pro. No live store products were created.");
