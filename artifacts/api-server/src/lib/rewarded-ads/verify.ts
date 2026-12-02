import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";

const KEYS_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";
const CACHE_MS = 6 * 60 * 60 * 1000; // Google's maximum is 24 hours.
export const rewardError = (status: number, message: string): never => {
  throw Object.assign(new Error(message), { status });
};
const verified = Symbol("Google-verified reward");
export type VerifiedReward = {
  readonly [verified]: true;
  transactionId: string;
  intentId: string;
  subject: string;
  adUnit: string;
  timestamp: number;
  payloadHash: string;
};

/** Fixed Google endpoint, bounded download/timeout/cache, and no stale-key fallback. */
export class GoogleRewardKeys {
  private keys = new Map<string, KeyObject>();
  private validUntil = 0;
  private lastAttempt = -Infinity;
  private loading: Promise<void> | null = null;
  constructor(private fetcher: typeof fetch = fetch, private now = () => Date.now()) {}

  async get(id: string): Promise<KeyObject> {
    const now = this.now();
    if (now < this.validUntil && this.keys.has(id)) return this.keys.get(id)!;
    if (!this.loading) {
      if (now - this.lastAttempt < 30_000) rewardError(503, "Reward verification is temporarily unavailable.");
      this.lastAttempt = now;
      this.loading = this.refresh().finally(() => { this.loading = null; });
    }
    try { await this.loading; }
    catch { rewardError(503, "Reward verification is temporarily unavailable."); }
    if (!this.keys.has(id)) throw Object.assign(new Error("Unknown reward signing key."), { status: 400, code: "REWARD_UNKNOWN_KEY" });
    return this.keys.get(id)!;
  }

  private async refresh() {
    const response = await this.fetcher(KEYS_URL, { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok || !response.body) throw new Error("Google keys unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 65536) throw new Error("Google keys response too large");
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!Array.isArray(data.keys) || !data.keys.length || data.keys.length > 100) throw new Error("Invalid Google keys");
    const keys = new Map<string, KeyObject>();
    for (const item of data.keys) {
      const id = String(item.keyId);
      if (!/^\d{1,20}$/.test(id) || typeof item.pem !== "string" || item.pem.length > 4096) throw new Error("Invalid Google key");
      const key = createPublicKey(item.pem);
      if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw new Error("Wrong signing curve");
      keys.set(id, key);
    }
    this.keys = keys;
    this.validUntil = this.now() + CACHE_MS;
  }
}

/**
 * Verify the ORIGINAL query bytes, not decoded/reordered URLSearchParams.
 * Only this function constructs a VerifiedReward; client completion flags cannot.
 */
export function inspectAdMobQuery(raw: string, now = Date.now()) {
  if (Buffer.byteLength(raw, "utf8") > 8192 || !/^[!-~]+$/.test(raw)) rewardError(400, "Invalid reward callback.");
  const match = /^(.*)&signature=([^&]+)&key_id=(\d{1,20})$/.exec(raw);
  if (!match) rewardError(400, "Missing reward signature.");
  const [signed, signatureRaw, keyId] = match!.slice(1) as [string, string, string];
  const params = new URLSearchParams(raw);
  const names = [...params.keys()];
  const required = ["ad_network", "ad_unit", "custom_data", "reward_amount", "reward_item", "timestamp", "transaction_id", "user_id", "signature", "key_id"];
  if (names.length !== required.length || new Set(names).size !== names.length || required.some(k => !params.has(k))) {
    rewardError(400, "Invalid reward parameters.");
  }
  let signature: string;
  try { signature = decodeURIComponent(signatureRaw); } catch { return rewardError(400, "Invalid reward signature."); }
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(signature!) || signature!.length > 128) rewardError(400, "Invalid reward signature.");
  const transactionId = params.get("transaction_id")!;
  const intentId = params.get("custom_data")!;
  const subject = params.get("user_id")!;
  const adUnit = params.get("ad_unit")!;
  const time = params.get("timestamp")!;
  const timestamp = Number(time);
  if (!/^[a-fA-F0-9]{16,128}$/.test(transactionId) ||
      !/^[A-Za-z0-9_-]{20,128}$/.test(intentId) || !/^[A-Za-z0-9_-]{20,128}$/.test(subject) ||
      !/^\d{1,30}$/.test(adUnit) || !/^\d{13}$/.test(time) || !Number.isSafeInteger(timestamp) ||
      timestamp > now + 60_000 || timestamp < now - 48 * 60 * 60 * 1000 ||
      params.get("reward_amount") !== "1" || params.get("reward_item") !== "ride" || !/^\d+$/.test(params.get("ad_network")!)) {
    rewardError(400, "Invalid or expired reward proof.");
  }
  return { signed, signature: signature!, keyId, transactionId, intentId, subject, adUnit, timestamp };
}

/** Untrusted inspection is suitable only for bounded intake, never for granting. */
export async function verifyAdMobQuery(raw: string, keys: Pick<GoogleRewardKeys, "get">, now = Date.now()): Promise<VerifiedReward> {
  const fields = inspectAdMobQuery(raw, now);
  const key = await keys.get(fields.keyId);
  let valid = false;
  try { valid = verify("sha256", Buffer.from(fields.signed), key, Buffer.from(fields.signature, "base64url")); }
  catch { /* Invalid DER is a bad signature, not a retryable provider outage. */ }
  if (!valid) rewardError(400, "Invalid reward signature.");
  return { [verified]: true, transactionId: fields.transactionId, intentId: fields.intentId,
    subject: fields.subject, adUnit: fields.adUnit, timestamp: fields.timestamp,
    payloadHash: createHash("sha256").update(fields.signed).digest("hex") };
}
