import {
  listApps, listProducts, listOfferings, listPackages,
  getProductsFromPackage, listEntitlements, getProductsFromEntitlement,
} from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient } from "./revenuecat-client";

// Read-only catalog inspection. Never initialize checkout, seed, or change billing mode.
const projectId = process.env.REVENUECAT_PROJECT_ID;
if (!projectId) throw new Error("RevenueCat project configuration is missing.");
const path = { project_id: projectId };
async function all<T>(load: (after?: string) => Promise<{ items: T[]; next_page?: string | null }>) {
  const items: T[] = [];
  let after: string | undefined;
  const seen = new Set<string>();
  for (let page = 0; page < 20; page++) {
    const data = await load(after);
    items.push(...data.items);
    if (!data.next_page) return items;
    const last = data.items.at(-1) as { id?: string } | undefined;
    if (!last?.id || seen.has(last.id)) throw new Error("Catalog pagination did not advance.");
    seen.add(last.id); after = last.id;
  }
  throw new Error("Catalog exceeded the inspection page limit; no complete result claimed.");
}
const [apps, products, offerings, entitlements] = await Promise.all([
  all(async after => (await listApps({ client: getUncachableRevenueCatClient(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data),
  all(async after => (await listProducts({ client: getUncachableRevenueCatClient(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data),
  all(async after => (await listOfferings({ client: getUncachableRevenueCatClient(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data),
  all(async after => (await listEntitlements({ client: getUncachableRevenueCatClient(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data),
]);
console.log(JSON.stringify({
  apps: apps.map(app => ({ id: app.id, name: app.name, type: app.type })),
  products: products.map(product => ({ id: product.id, appId: product.app_id,
    identifier: product.store_identifier, type: product.type, subscription: product.subscription })),
  offerings: offerings.map(offering => ({ id: offering.id, key: offering.lookup_key, current: offering.is_current })),
}, null, 2));
for (const product of products) {
  if (!apps.some(app => app.id === product.app_id && app.type === "test_store")) continue;
  const result = await getUncachableRevenueCatClient().get({
    url: "/projects/{project_id}/products/{product_id}/test_store_prices",
    path: { ...path, product_id: product.id }, throwOnError: true,
  });
  console.log(JSON.stringify({ productId: product.id, testStorePrices: result.data }));
}
for (const offering of offerings) {
  if (!offering.is_current) continue;
  const packages = await all(async after => (await listPackages({
    client: getUncachableRevenueCatClient(), path: { ...path, offering_id: offering.id },
    query: { limit: 100, starting_after: after }, throwOnError: true,
  })).data);
  for (const pkg of packages) {
    const links = await all(async after => (await getProductsFromPackage({
      client: getUncachableRevenueCatClient(), path: { ...path, package_id: pkg.id },
      query: { limit: 100, starting_after: after }, throwOnError: true,
    })).data);
    console.log(JSON.stringify({ package: pkg.lookup_key, offering: offering.lookup_key, products: links }));
  }
}
for (const entitlement of entitlements) {
  const links = await all(async after => (await getProductsFromEntitlement({
    client: getUncachableRevenueCatClient(), path: { ...path, entitlement_id: entitlement.id },
    query: { limit: 100, starting_after: after }, throwOnError: true,
  })).data);
  console.log(JSON.stringify({ entitlement: entitlement.lookup_key, products: links }));
}
