import { ReplitConnectors } from "@replit/connectors-sdk";
import { createClient } from "@replit/revenuecat-sdk/client";

/** Resolve connector credentials per request; never persist or print access tokens. */
export function getUncachableRevenueCatClient() {
  const connectors = new ReplitConnectors();
  return createClient({
    baseUrl: "https://api.revenuecat.com/v2",
    fetch: connectors.createProxyFetch("revenuecat"),
  });
}
