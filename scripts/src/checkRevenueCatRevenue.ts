import { getOverviewMetrics, getRevenueMetric, listApps } from "@replit/revenuecat-sdk";
import { getUncachableRevenueCatClient } from "./revenuecat-client";

const projectId = process.env.REVENUECAT_PROJECT_ID;
if (!projectId) throw new Error("RevenueCat project configuration is missing.");
const endDate = new Date().toISOString().slice(0, 10);
const startDate = `${endDate.slice(0, 7)}-01`;
const path = { project_id: projectId };

// Read-only aggregates and app metadata; never print customer details or keys.
const [overview, revenue, apps] = await Promise.all([
  getOverviewMetrics({
    client: getUncachableRevenueCatClient(),
    path,
    query: { currency: "USD" },
  }),
  getRevenueMetric({
    client: getUncachableRevenueCatClient(),
    path,
    query: {
      start_date: new Date(`${startDate}T00:00:00Z`),
      end_date: new Date(`${endDate}T00:00:00Z`),
      currency: "USD",
    },
    // The SDK models date-only parameters as Date; the API expects YYYY-MM-DD.
    querySerializer: () => new URLSearchParams({
      start_date: startDate, end_date: endDate, currency: "USD",
    }).toString(),
  }),
  listApps({
    client: getUncachableRevenueCatClient(),
    path,
    query: { limit: 100 },
  }),
]);

for (const [label, result] of [
  ["overview", overview],
  ["month_to_date_revenue", revenue],
  ["apps", apps],
] as const) {
  if (result.error || !result.data) {
    console.log(JSON.stringify({
      section: label,
      unavailable: true,
      status: result.response?.status ?? null,
      error: result.error && typeof result.error === "object" && "type" in result.error
        ? result.error.type : "unavailable",
    }));
  } else if (label === "apps") {
    console.log(JSON.stringify({
      section: label,
      apps: apps.data?.items.map(app => ({
        name: app.name,
        type: app.type,
        isConfiguredTestStore: app.id === process.env.REVENUECAT_TEST_STORE_APP_ID,
      })),
      hasMore: !!apps.data?.next_page,
    }));
  } else {
    console.log(JSON.stringify({
      section: label,
      ...(label === "month_to_date_revenue" ? { startDate, endDate } : {}),
      data: result.data,
    }));
  }
}
