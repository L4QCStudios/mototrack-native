import { ReplitConnectors } from "@replit/connectors-sdk";
import { pool } from "@workspace/db";
import { z } from "zod";
import { testBillingEnabled } from "./billing-policy";

const entitlements = z.object({
  items: z.array(z.object({ id: z.string() })), next_page: z.string().nullable().optional(),
});
const subscription = z.object({
  gives_access: z.boolean(), store: z.string(), environment: z.string(),
  ends_at: z.number().nullable(), entitlements,
});
const subscriptions = z.object({
  items: z.array(subscription), next_page: z.string().nullable().optional(),
});
type Subscription = z.infer<typeof subscription>;
type Query = Pick<typeof pool, "query">;
const lastChecked = new Map<string, number>();
const pending = new Map<string, Promise<void>>();
const failedAt = new Map<string, number>();
const unavailable = () => Object.assign(new Error("Could not verify your subscription. Please retry; no purchase access was changed."), { status: 503 });

/** The provider, not a client receipt/body/isPro flag, determines entitlement. */
export function verifiedTestExpiry(items: Subscription[], entitlementId: string, now = Date.now()) {
  const expiries = items.filter(item =>
    item.store === "test_store" && item.environment === "sandbox" && item.gives_access &&
    !item.entitlements.next_page && item.entitlements.items.some(e => e.id === entitlementId) &&
    item.ends_at !== null && Number.isFinite(item.ends_at) && item.ends_at > now,
  ).map(item => item.ends_at!);
  return expiries.length ? new Date(Math.max(...expiries)) : null;
}

export async function persistVerifiedSubscription(database: Query, owner: string, expires: Date | null) {
  // Preserve separately granted/admin Pro access, including the owner's test account.
  const result = await database.query(`UPDATE redline_users SET
      subscription_status=$2,subscription_source='revenuecat_test',pro_expires_at=$3
    WHERE id=$1 AND (subscription_source='revenuecat_test' OR subscription_status<>'pro'
      OR pro_expires_at IS NULL OR pro_expires_at<=clock_timestamp())
      AND ($3::timestamptz IS NOT NULL OR subscription_source='revenuecat_test')`,
  [owner, expires ? "pro" : "free", expires]);
  return result.rowCount;
}

async function fetchExpiry(owner: string) {
  const project = process.env.REVENUECAT_PROJECT_ID;
  const entitlement = process.env.REVENUECAT_ENTITLEMENT_ID;
  if (!testBillingEnabled() || !project || !entitlement) throw unavailable();
  const connector = new ReplitConnectors();
  const path = `/v2/projects/${encodeURIComponent(project)}/customers/${encodeURIComponent(owner)}/subscriptions?environment=sandbox&limit=100`;
  let next: string | null = path;
  const items: Subscription[] = [];
  for (let page = 0; next && page < 20; page++) {
    // Only follow this customer's pagination, never a URL supplied by a client.
    if (!next.startsWith(path.split("?")[0] + "?")) throw unavailable();
    const response = await connector.proxy("revenuecat", next, { method: "GET", signal: AbortSignal.timeout(8000) });
    if (response.status === 404 && page === 0) {
      const error = await response.json().catch(() => null);
      // A missing project/app must never be mistaken for a revoked subscription.
      if (error && typeof error === "object" && "type" in error && error.type === "resource_missing"
        && "message" in error && typeof error.message === "string" && /customer/i.test(error.message)) return null;
      throw unavailable();
    }
    if (!response.ok) throw unavailable();
    const body = subscriptions.parse(await response.json());
    if (body.items.some(item => item.entitlements.next_page)) throw unavailable();
    items.push(...body.items);
    next = body.next_page ?? null;
  }
  if (next) throw unavailable();
  return verifiedTestExpiry(items, entitlement);
}

export async function syncRevenueCat(owner: string, force = false) {
  if (!testBillingEnabled()) throw unavailable();
  const existing = pending.get(owner);
  if (existing) {
    await existing;
    return;
  }
  if (Date.now() - (failedAt.get(owner) ?? 0) < 5000) throw unavailable();
  if (Date.now() - (lastChecked.get(owner) ?? 0) < (force ? 750 : 60_000)) return;
  const work = (async () => {
    const expiry = await fetchExpiry(owner);
    await persistVerifiedSubscription(pool, owner, expiry);
    // Bounded process cache; no product catalog is stored locally.
    if (lastChecked.size > 5000) lastChecked.clear();
    lastChecked.set(owner, Date.now());
    failedAt.delete(owner);
  })();
  pending.set(owner, work);
  try { await work; }
  catch {
    if (failedAt.size > 5000) failedAt.clear();
    failedAt.set(owner, Date.now());
    throw unavailable();
  }
  finally { if (pending.get(owner) === work) pending.delete(owner); }
}
