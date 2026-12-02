import { createHash } from "node:crypto";
import rawSettings from "./settings.json";
import { legalDocuments } from "./content";

type LegalSettings = {
  publisherName: string | null; supportEmail: string | null; policyVersion: string;
  operatorName: string | null; operatorType: string | null; publisherRegion: string | null; privacyEmail: string | null;
  publisherCountry: string | null; minimumAccountAge: number | null; iosEula: string | null;
  reviewStatus: string; reviewedContentSha256: string | null; effectiveDate: string | null;
  retentionPolicyApproved: boolean;
  englishWordingApproval?: { scope: string; contentSha256: string };
};
const settings: LegalSettings = rawSettings;

export function legalContentSha256() {
  return createHash("sha256").update(JSON.stringify({
    documents: legalDocuments, publisherName: settings.publisherName,
    operatorName: settings.operatorName, operatorType: settings.operatorType,
    publisherRegion: settings.publisherRegion, privacyEmail: settings.privacyEmail,
    supportEmail: settings.supportEmail, policyVersion: settings.policyVersion,
    publisherCountry: settings.publisherCountry, minimumAccountAge: settings.minimumAccountAge,
    iosEula: settings.iosEula,
    effectiveDate: settings.effectiveDate, retentionPolicyApproved: settings.retentionPolicyApproved,
  })).digest("hex");
}
export function isEnglishWordingApproved(contentHash = legalContentSha256()) {
  return settings.englishWordingApproval?.scope === "wording_only" &&
    settings.englishWordingApproval.contentSha256 === contentHash;
}
export function getLegalConfig() {
  // These documents contain explicit draft language. A flag cannot finalize them.
  return {
    ...settings, status: "draft" as const, contentSha256: legalContentSha256(),
    englishWordingApproved: isEnglishWordingApproved(),
    unresolved: [
      ...(!settings.publisherName ? ["Public publisher identity is not confirmed."] : []),
      ...(!settings.supportEmail ? ["A monitored public support contact is not confirmed."] : []),
      "The intended minimum account age must be enforced across registration and sign-in before release; the 18+ discovery check is separate.",
      ...(!isEnglishWordingApproved() ? ["The current English wording needs publisher approval."] : []),
      "Retention, provider deletion, final policy adoption and other-language review remain unresolved.",
      "Public hosting and production service verification are not complete.",
    ],
  };
}
export type LegalConfig = ReturnType<typeof getLegalConfig>;
