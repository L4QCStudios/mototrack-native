/** Test purchases must never grant access in a published production server. */
export function testBillingEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.MOTOTRACK_BILLING_MODE === "test";
}

export function subscriptionSourceAllowed(source: string | null | undefined) {
  return source !== "revenuecat_test" || testBillingEnabled();
}
