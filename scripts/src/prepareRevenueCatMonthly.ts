import {
  listApps, listProducts, listOfferings, listPackages, listEntitlements,
  getProductsFromPackage, getProductsFromEntitlement, listCustomers, listSubscriptions,
  createProduct, attachProductsToEntitlement, detachProductsFromEntitlement,
  attachProductsToPackage, detachProductsFromPackage, deleteProduct,
} from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient as client } from "./revenuecat-client";

/** Catalog maintenance only. Never configures checkout or creates a transaction. */
async function all<T>(load: (after?: string) => Promise<{ items: T[]; next_page?: string | null }>) {
  const items: T[] = [], seen = new Set<string>();
  let after: string | undefined;
  for (let page = 0; page < 20; page++) {
    const data = await load(after); items.push(...data.items);
    if (!data.next_page) return items;
    const id = (data.items.at(-1) as { id?: string } | undefined)?.id;
    if (!id || seen.has(id)) throw new Error("Pagination did not advance.");
    seen.add(id); after = id;
  }
  throw new Error("Catalog inspection was incomplete.");
}
function requireFact(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
async function main() {
  requireFact(process.env.MOTOTRACK_BILLING_MODE === "disabled", "Purchase mode must stay disabled.");
  const project = process.env.REVENUECAT_PROJECT_ID, appId = process.env.REVENUECAT_TEST_STORE_APP_ID;
  requireFact(project && appId, "Existing catalog configuration is required.");
  const path = { project_id: project };
  const apps = await all(async after => (await listApps({ client: client(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data);
  requireFact(apps.some(a => a.id === appId && a.type === "test_store"), "Configured app is not the existing Test Store.");
  const products = await all(async after => (await listProducts({ client: client(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data);
  const offerings = await all(async after => (await listOfferings({ client: client(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data);
  const current = offerings.filter(o => o.is_current);
  requireFact(current.length === 1, "A unique current offering is required.");
  const offering = current[0];
  const packages = await all(async after => (await listPackages({ client: client(),
    path: { ...path, offering_id: offering.id }, query: { limit: 100, starting_after: after }, throwOnError: true })).data);
  const monthly = packages.find(p => p.lookup_key === "$rc_monthly"), annual = packages.find(p => p.lookup_key === "$rc_annual");
  requireFact(monthly && annual, "Reuse the existing monthly and annual packages.");
  async function packageProducts(packageId: string) {
    return all(async after => (await getProductsFromPackage({ client: client(), path: { ...path, package_id: packageId },
      query: { limit: 100, starting_after: after }, throwOnError: true })).data);
  }
  async function prices(productId: string) {
    const result = await client().get({
      url: "/projects/{project_id}/products/{product_id}/test_store_prices",
      path: { ...path, product_id: productId }, throwOnError: true,
    });
    requireFact(Array.isArray(result.data), "Price response is invalid.");
    return result.data as { currency: string; amount_micros: number }[];
  }
  const annualLinks = await packageProducts(annual.id);
  const annualProduct = annualLinks.find(p => p.product.app_id === appId)?.product;
  requireFact(annualProduct?.type === "subscription" && annualProduct.subscription?.duration === "P1Y",
    "Preserve the existing annual subscription.");
  requireFact((await prices(annualProduct.id)).some(p => p.currency === "USD" && p.amount_micros === 34990000),
    "Annual price must already match the approved USD 34.99.");
  const entitlements = await all(async after => (await listEntitlements({ client: client(), path,
    query: { limit: 100, starting_after: after }, throwOnError: true })).data);
  const pro = [];
  for (const entitlement of entitlements) {
    const linked = await all(async after => (await getProductsFromEntitlement({ client: client(),
      path: { ...path, entitlement_id: entitlement.id }, query: { limit: 100, starting_after: after }, throwOnError: true })).data);
    if (linked.some(p => p.id === annualProduct.id)) pro.push(entitlement);
  }
  requireFact(pro.length === 1, "Annual Pro must identify one existing entitlement.");
  const targetIdentifier = "mototrack_pro_monthly_usd_599";
  const matches = products.filter(p => p.app_id === appId && p.store_identifier === targetIdentifier);
  requireFact(matches.length <= 1, "Ambiguous monthly replacement.");
  let target = matches[0];
  if (target) {
    requireFact(target.type === "subscription" && target.subscription?.duration === "P1M", "Replacement must be a monthly subscription.");
  }
  const old = products.filter(p => p.app_id === appId && p.id !== target?.id && p.subscription?.duration === "P1M");
  const oldIds = new Set(old.map(p => p.id));
  // Deleting a historical product could harm recovery/auditing: stop before any write.
  async function assertNoHistory() {
    const customers = await all(async after => (await listCustomers({ client: client(), path,
      query: { limit: 100, starting_after: after }, throwOnError: true })).data);
    for (const customer of customers) {
      const subscriptions = await all(async after => (await listSubscriptions({ client: client(),
        path: { ...path, customer_id: customer.id }, query: { limit: 100, starting_after: after, environment: "sandbox" },
        throwOnError: true })).data);
      requireFact(!subscriptions.some(s => !!s.product_id && oldIds.has(s.product_id)),
        "An old monthly product has purchase history. Nothing may delete that history.");
    }
  }
  await assertNoHistory();
  // Do not silently disturb a different offering's product associations.
  for (const o of offerings) {
    const entries = o.id === offering.id ? packages : await all(async after => (await listPackages({
      client: client(), path: { ...path, offering_id: o.id }, query: { limit: 100, starting_after: after }, throwOnError: true })).data);
    for (const pkg of entries) {
      if (pkg.id === monthly.id) continue;
      requireFact(!(await packageProducts(pkg.id)).some(p => oldIds.has(p.product.id)),
        "An old monthly product is used by another package; manual review is required.");
    }
  }
  console.log(JSON.stringify({ phase: "inspection", purchasing: "disabled", catalogOnly: true,
    annualUsd: 34.99, monthlyUsd: 5.99, unusedMonthlyProductsToReplace: old.length,
    productionStoreApps: apps.filter(a => ["app_store", "play_store"].includes(a.type)).length }));
  if (!process.argv.includes("--apply")) return;
  if (!target) {
    target = (await createProduct({ client: client(), path, body: {
      app_id: appId, store_identifier: targetIdentifier, type: "subscription",
      display_name: "MotoTrack Pro Monthly USD 5.99", title: "MotoTrack Pro Monthly",
      subscription: { duration: "P1M" },
    }, throwOnError: true })).data;
  }
  let targetPrices = await prices(target.id);
  if (!targetPrices.length) {
    await client().post({
      url: "/projects/{project_id}/products/{product_id}/test_store_prices",
      path: { ...path, product_id: target.id }, body: { prices: [{ currency: "USD", amount_micros: 5990000 }] },
      throwOnError: true,
    });
    targetPrices = await prices(target.id);
  }
  requireFact(targetPrices.some(p => p.currency === "USD" && p.amount_micros === 5990000),
    "Monthly price did not verify; no package switch is allowed.");
  await attachProductsToEntitlement({ client: client(), path: { ...path, entitlement_id: pro[0].id },
    body: { product_ids: [target.id] }, throwOnError: true });
  const previous = (await packageProducts(monthly.id)).filter(p => p.product.app_id === appId && p.product.id !== target.id);
  if (previous.length) {
    await detachProductsFromPackage({ client: client(), path: { ...path, package_id: monthly.id },
      body: { product_ids: previous.map(p => p.product.id) }, throwOnError: true });
  }
  try {
    if (!(await packageProducts(monthly.id)).some(p => p.product.id === target.id)) {
      await attachProductsToPackage({ client: client(), path: { ...path, package_id: monthly.id },
        body: { products: [{ product_id: target.id, eligibility_criteria: "all" }] }, throwOnError: true });
    }
  } catch (error) {
    if (previous.length) await attachProductsToPackage({ client: client(), path: { ...path, package_id: monthly.id },
      body: { products: previous.map(p => ({ product_id: p.product.id, eligibility_criteria: "all" as const })) }, throwOnError: true });
    throw error;
  }
  requireFact((await packageProducts(monthly.id)).some(p => p.product.id === target.id), "Monthly package did not verify.");
  requireFact((await packageProducts(annual.id)).some(p => p.product.id === annualProduct.id), "Annual package changed unexpectedly.");
  await assertNoHistory();
  for (const product of old) {
    await detachProductsFromEntitlement({ client: client(), path: { ...path, entitlement_id: pro[0].id },
      body: { product_ids: [product.id] }, throwOnError: true });
    await deleteProduct({ client: client(), path: { ...path, product_id: product.id }, throwOnError: true });
  }
  console.log(JSON.stringify({ phase: "complete", purchasing: "disabled", catalogOnly: true,
    monthlyUsd: 5.99, monthlyPeriod: "P1M", annualUsd: 34.99, annualPeriod: "P1Y",
    sameProEntitlement: true, transactionsCreated: 0 }));
}
main().catch(error => {
  // API/connector failures can contain sensitive request context; do not serialize them.
  console.error(error instanceof Error && !("response" in error) ? error.message : "Catalog maintenance did not complete.");
  process.exitCode = 1;
});
