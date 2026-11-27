import { createHmac, timingSafeEqual } from "node:crypto";
import { userHash, fail } from "./store";
function signature(hash: string, key = process.env.SESSION_SECRET) {
  if (!key) return fail(503, "Device cleanup needs the server SESSION_SECRET configured.");
  return createHmac("sha256", key).update("mototrack-device-deletion-v1:" + hash).digest("base64url");
}
/** Not an auth token: permits exactly one boolean deletion-status lookup. */
export function deviceCleanupProof(owner: string) {
  const hash = userHash(owner); return hash + "." + signature(hash);
}
export function verifyDeviceProof(proof: string) {
  const [hash, supplied, extra] = proof.split(".");
  if (extra || !hash || !supplied || !/^[a-f0-9]{64}$/.test(hash) || !/^[A-Za-z0-9_-]{43}$/.test(supplied)) return fail(403, "Invalid device cleanup proof.");
  const expected = signature(hash);
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) return fail(403, "Invalid device cleanup proof.");
  return hash;
}
