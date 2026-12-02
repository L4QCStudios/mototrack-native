import { getAuth, clerkClient } from "@clerk/express";
import type { Request } from "express";
import { pool } from "@workspace/db";
import { userHash, inTransaction } from "./social/store";
import { syncRevenueCat } from "./revenuecat";
import { testBillingEnabled } from "./billing-policy";
const deleted = () => Object.assign(new Error("This account was deleted. Sign in with another account."), { status: 401, code: "ACCOUNT_DELETED" });
export type User = { id: string; email: string; full_name: string; role: string; can_publish_official_events?: boolean };
export async function identity(req: Request, required = false): Promise<User | null> {
  const id = getAuth(req).userId;
  if (!id) {
    if (required) throw Object.assign(new Error("Sign in to continue."), { status: 401 });
    return null;
  }
  if ((await pool.query("SELECT 1 FROM deleted_accounts WHERE user_hash=$1", [userHash(id)])).rowCount)
    throw deleted();
  const found = await pool.query("SELECT * FROM redline_users WHERE id=$1", [id]);
  if (found.rows[0]) {
    if (found.rows[0].subscription_source === "revenuecat_test" && testBillingEnabled())
      await syncRevenueCat(id);
    return found.rows[0];
  }
  const account = await clerkClient.users.getUser(id);
  const email = account.emailAddresses.find(e => e.id === account.primaryEmailAddressId)?.emailAddress ?? "";
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ") || email.split("@")[0] || "Rider";
  return provisionAppUser(id, email, name);
}

/** Called only after Clerk has authenticated an account not yet stored here. */
export async function provisionAppUser(id: string, email: string, name: string): Promise<User> {
  return inTransaction(async c => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["social:" + id]);
    if ((await c.query("SELECT 1 FROM deleted_accounts WHERE user_hash=$1", [userHash(id)])).rowCount) throw deleted();
    const existing = (await c.query("SELECT * FROM redline_users WHERE id=$1", [id])).rows[0];
    if (existing) return existing;
    return (await c.query("INSERT INTO redline_users(id,email,full_name,app_tour_status) VALUES($1,$2,$3,'pending') RETURNING *", [id, email, name])).rows[0];
  });
}
