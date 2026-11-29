import { getProduct, listCustomers, listProjects, listSubscriptions } from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient } from "./revenuecat-client";

const projectId = process.env.REVENUECAT_PROJECT_ID;
if (!projectId) throw new Error("RevenueCat project configuration is missing.");

const [projects, customers] = await Promise.all([
  listProjects({
    client: getUncachableRevenueCatClient(),
    query: { limit: 100 },
    throwOnError: true,
  }),
  listCustomers({
    client: getUncachableRevenueCatClient(),
    path: { project_id: projectId },
    query: { limit: 10 },
    throwOnError: true,
  }),
]);

const project = projects.data.items.find(item => item.id === projectId);
if (!project) throw new Error("Configured project was not found in the accessible project list.");
console.log(JSON.stringify({
  project: { id: project.id, name: project.name },
  sampledCustomers: customers.data.items.length,
  moreCustomers: !!customers.data.next_page,
}));

// Read-only provider evidence. No emails, attributes, credentials or tokens.
for (const customer of customers.data.items) {
  const { data } = await listSubscriptions({
    client: getUncachableRevenueCatClient(),
    path: { project_id: projectId, customer_id: customer.id },
    query: { environment: "sandbox", limit: 10 },
    throwOnError: true,
  });
  for (const subscription of data.items) {
    if (subscription.store !== "test_store") continue;
    const product = subscription.product_id ? (await getProduct({
      client: getUncachableRevenueCatClient(),
      path: { project_id: projectId, product_id: subscription.product_id },
      throwOnError: true,
    })).data : null;
    console.log(JSON.stringify({
      testCustomerId: customer.id,
      store: subscription.store,
      environment: subscription.environment,
      status: subscription.status,
      givesAccess: subscription.gives_access,
      autoRenewalStatus: subscription.auto_renewal_status,
      productType: product?.type ?? null,
      subscriptionDuration: product?.subscription?.duration ?? null,
      startsAt: new Date(subscription.starts_at).toISOString(),
      endsAt: subscription.ends_at ? new Date(subscription.ends_at).toISOString() : null,
      entitlements: subscription.entitlements.items.map(item => item.lookup_key),
    }));
  }
  if (data.next_page) console.log(JSON.stringify({ additionalSubscriptionsNotInspected: true }));
}
