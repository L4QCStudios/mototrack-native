/** Invite codes are opaque, case-sensitive base64url tokens, not crew codes. */
export function normalizeGroupInviteCode(value: string | string[] | null | undefined): string {
  return (Array.isArray(value) ? value[0] ?? '' : value ?? '').trim();
}

export function groupJoinCommand(value: string | string[] | null | undefined) {
  return { kind: 'group.join' as const, code: normalizeGroupInviteCode(value) };
}

export const GROUP_INVITE_INPUT_PROPS = {
  autoCapitalize: 'none' as const, autoCorrect: false, spellCheck: false,
};
