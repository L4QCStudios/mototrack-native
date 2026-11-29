import { getProductsFromEntitlement, listApps, listEntitlements, listOfferings, listPackages, listProducts } from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient } from "./revenuecat-client";

const projectId = process.argv[2] || process.env.REVENUECAT_PROJECT_ID;
if (!projectId) throw new Error("Provide a RevenueCat project ID.");
const client = getUncachableRevenueCatClient();
const options = { client, path: { project_id: projectId }, throwOnError: true as const, query: { limit: 100 } };
const [apps, entitlements, offerings, products] = await Promise.all([
  listApps(options), listEntitlements(options), listOfferings(options), listProducts(options),
]);
// Catalog metadata only. Public SDK keys and customer details do not belong in logs.
console.log(JSON.stringify({
  apps: apps.data?.items.map(({ id, name, type }) => ({ id, name, type })),
  entitlements: entitlements.data?.items.map(({ id, lookup_key, display_name }) => ({ id, lookup_key, display_name })),
  offerings: offerings.data?.items.map(({ id, lookup_key, is_current }) => ({ id, lookup_key, is_current })),
  products: products.data?.items.map(({ id, store_identifier, app_id }) => ({ id, store_identifier, app_id })),
  hasMore: [apps.data, entitlements.data, offerings.data, products.data].some(result => result?.next_page),
}, null, 2));

for (const entitlement of entitlements.data?.items ?? []) {
  const { data } = await getProductsFromEntitlement({
    client, path: { project_id: projectId, entitlement_id: entitlement.id }, throwOnError: true,
  });
  console.log("Entitlement product links:", JSON.stringify(data));
}
for (const offering of offerings.data?.items ?? []) {
  const { data } = await listPackages({
    client, path: { project_id: projectId, offering_id: offering.id },
    query: { expand: ["items.product"] }, throwOnError: true,
  });
  console.log("Offering packages:", JSON.stringify(data));
}
for (const product of products.data?.items ?? []) {
  if (!apps.data?.items.some(app => app.id === product.app_id && app.type === "test_store")) continue;
  const result = await client.get({
    url: "/projects/{project_id}/products/{product_id}/test_store_prices",
    path: { project_id: projectId, product_id: product.id },
  });
  if (result.error || !result.response?.ok) {
    throw new Error(`Could not read test prices (HTTP ${result.response?.status ?? "unavailable"}).`);
  }
  console.log("Test product:", JSON.stringify(product));
  console.log("Test prices:", JSON.stringify({ product: product.id, status: result.response.status, data: result.data }));
}
