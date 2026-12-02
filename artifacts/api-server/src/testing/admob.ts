// Isolated, locally signed test proofs. Never imported by application routes.
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { issueRewardIntent, processAdMobCallback } from "../lib/rewarded-ads/store";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
export const fixtureKeys = { get: async (_id: string) => publicKey };
export const fixturePem = publicKey.export({ format: "pem", type: "spki" }).toString();
export async function fixtureIntent(userId: string) {
  return issueRewardIntent(userId, randomUUID(), "1234567890", true);
}
export function fixtureQuery(intent: Record<string, any>, changes: Record<string, string> = {}) {
  const values = {
    ad_network: "5450213213286189855", ad_unit: intent.ad_unit,
    custom_data: intent.id, reward_amount: "1", reward_item: "ride",
    timestamp: String(Date.now()), transaction_id: randomBytes(16).toString("hex"),
    user_id: intent.subject, ...changes,
  };
  const raw = new URLSearchParams(Object.entries(values).sort(([a], [b]) => a.localeCompare(b))).toString();
  return fixtureSignedQuery(raw);
}
export function fixtureSignedQuery(raw: string) {
  return raw + "&signature=" + sign("sha256", Buffer.from(raw), privateKey).toString("base64url") + "&key_id=1234";
}
export async function earnFixtureReward(userId: string) {
  const intent = await fixtureIntent(userId);
  return processAdMobCallback(fixtureQuery(intent), fixtureKeys);
}
