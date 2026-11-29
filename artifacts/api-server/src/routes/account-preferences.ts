import { Router } from "express";
import { pool } from "@workspace/db";
import {
  GetAccountPreferencesResponse,
  UpdateAccountPreferencesBody,
  UpdateAccountPreferencesResponse,
} from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";

const router = Router();
router.get("/", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  // Keep auto-language activity messages in the last active phone's language.
  const requestedLocale = req.get("Accept-Language")?.split(",")[0]?.split(";")[0]?.trim();
  if (requestedLocale && requestedLocale.length <= 64) {
    let locale: string | undefined;
    try { locale = Intl.getCanonicalLocales(requestedLocale)[0]; } catch { /* Ignore invalid browser hints. */ }
    if (locale) await pool.query("UPDATE redline_users SET locale=$2 WHERE id=$1 AND locale IS DISTINCT FROM $2", [user.id, locale]);
  }
  const result = await pool.query("SELECT id AS owner_id, language, units FROM redline_users WHERE id=$1", [user.id]);
  if (!result.rows[0]) { res.status(401).json({ error: "Sign in again to load your preferences." }); return; }
  res.json(GetAccountPreferencesResponse.parse(result.rows[0]));
});
router.patch("/", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const input = UpdateAccountPreferencesBody.parse(req.body);
  if (input.owner_id !== user.id) {
    res.status(409).json({ error: "The signed-in account changed. Reopen settings and try again." }); return;
  }
  const result = await pool.query(
    "UPDATE redline_users SET language=$2,units=$3 WHERE id=$1 RETURNING id AS owner_id,language,units",
    [user.id, input.language, input.units],
  );
  if (!result.rows[0]) { res.status(401).json({ error: "Sign in again to save your preferences." }); return; }
  res.json(UpdateAccountPreferencesResponse.parse(result.rows[0]));
});
export default router;
