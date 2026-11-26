import { getAuth, clerkClient } from "@clerk/express";
import type { Request } from "express";
import { pool } from "@workspace/db";
export type User = { id: string; email: string; full_name: string; role: string };
export async function identity(req: Request, required = false): Promise<User | null> {
  const id = getAuth(req).userId;
  if (!id) {
    if (required) throw Object.assign(new Error("Sign in to continue."), { status: 401 });
    return null;
  }
  const found = await pool.query("SELECT * FROM redline_users WHERE id=$1", [id]);
  if (found.rows[0]) return found.rows[0];
  const account = await clerkClient.users.getUser(id);
  const email = account.emailAddresses.find(e => e.id === account.primaryEmailAddressId)?.emailAddress ?? "";
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ") || email.split("@")[0] || "Rider";
  const saved = await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET email=EXCLUDED.email RETURNING *", [id, email, name]);
  return saved.rows[0];
}
