/**
 * Explicit publisher-run grant, never a request handler or automatic bootstrap.
 * Resolve the approved identifier in the current environment; never copy IDs
 * between Development and Production and never create a user/password here.
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
const require = createRequire(new URL("../artifacts/api-server/package.json", import.meta.url));
const { clerkClient } = require("@clerk/express");
const supplied = process.argv[2]?.trim();
const username = supplied?.replace(/^@/, "").toLowerCase();
const friendCode = supplied && !supplied.startsWith("@") && /^RDL-[A-Z0-9]{4}$/i.test(supplied) ? supplied.toUpperCase() : null;
if (!username || !/^[a-z0-9_-]{3,64}$/.test(username)) throw new Error("Supply the publisher-approved username.");
try {
  let matches = friendCode
    ? (await pool.query("SELECT DISTINCT created_by_id AS id FROM riders WHERE friend_code=$1", [friendCode])).rows
    : (await pool.query(`SELECT DISTINCT created_by_id AS id FROM riders
      WHERE lower(ltrim(handle,'@'))=$1 OR lower(regexp_replace(display_name,'[^a-zA-Z0-9]','','g'))=$1`, [username])).rows;
  if (matches.length === 0 && !friendCode) {
    const found = await clerkClient.users.getUserList({ username: [username], limit: 2 });
    if (found.data.length === 1 && found.data[0].username?.toLowerCase() === username) {
      matches = (await pool.query("SELECT id FROM redline_users WHERE id=$1", [found.data[0].id])).rows;
    }
  }
  if (matches.length !== 1) {
    console.log(JSON.stringify({ granted: false, reason: matches.length ? "ambiguous_identifier" : "approved_account_not_found" }));
    process.exitCode = 2;
  } else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const grant = (await c.query("INSERT INTO community_reviewers(user_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING user_id", [matches[0].id])).rowCount;
      if (grant) await c.query(`INSERT INTO community_moderation_audit(id,reviewer_id,target_id,action,reason,request_key,fingerprint)
        VALUES($1,$2,$2,'role.grant','Publisher approved this account for moderation',$3,'publisher-grant')`,
      [randomUUID(), matches[0].id, "grant:" + randomUUID()]);
      await c.query("COMMIT");
      console.log(JSON.stringify({ authorized: true, newlyGranted: !!grant }));
    } catch (error) { await c.query("ROLLBACK"); throw error; }
    finally { c.release(); }
  }
} finally { await pool.end(); }
