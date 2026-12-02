import { listApps, listProducts } from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient } from "./revenuecat-client";

// Read-only catalog inspection: never initialize checkout or print credentials.
const projectId = process.env.REVENUECAT_PROJECT_ID;
if (!projectId) throw new Error("RevenueCat project configuration is missing.");
const client = getUncachableRevenueCatClient();
const options = {
  client, path: { project_id: projectId },
  query: { limit: 100 }, throwOnError: true as const,
};
const [apps, products] = await Promise.all([listApps(options), listProducts(options)]);
if (!apps.data || !products.data || apps.data.next_page || products.data.next_page) {
  throw new Error("Catalog inspection is incomplete; paginate before drawing conclusions.");
}
console.log(JSON.stringify({
  stores: apps.data.items.map(app => ({
    type: app.type,
    productCount: products.data.items.filter(product => product.app_id === app.id).length,
  })),
  localizedCheckoutVerified: false,
  limitation: "Catalog metadata is not a storefront price quote. Verify localized SDK prices and checkout in each supported real store before release.",
}, null, 2));
