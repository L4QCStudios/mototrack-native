export const COMMUNITY_POLICY_VERSION = "mototrack-community-1";
export const COMMUNITY_RULES = [
  "No explicit sexual content.",
  "No hate, harassment or threats.",
  "No scams or illegal content.",
  "Do not expose someone else's private location or personal information.",
] as const;

/** Columns and binds are trusted SQL expressions supplied by server code. */
export function communityVisibleSql(owner: string, own: string | null) {
  return `(${own ? `${owner}=${own} OR ` : ""}NOT EXISTS(
    SELECT 1 FROM community_restrictions safety WHERE safety.user_id=${owner} AND safety.active=true))`;
}
