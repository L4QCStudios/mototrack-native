import type { RedlineState } from './data';
import type { Rider } from './types';

export type CrewResult = { ok: true; message: string; rider: Rider } | { ok: false; message: string };

/** Mirrors friends.js: lookup by code, guard, create pending Friendship. */
export async function sendCrewRequest(
  state: RedlineState,
  create: (entity: string, data: Record<string, unknown>) => Promise<unknown>,
  target: Rider | null,
): Promise<CrewResult> {
  if (!target) return { ok: false, message: 'No rider found for that code.' };
  if (!state.me || !state.uid) return { ok: false, message: 'Your rider profile is still loading.' };
  if (target.created_by_id === state.uid) return { ok: false, message: "That's your own code — share it with a friend instead." };
  if (state.relation(target.created_by_id)) return { ok: false, message: 'You two are already connected.' };
  await create('Friendship', {
    requester_id: state.uid,
    requester_name: state.me.display_name,
    requester_avatar: state.me.avatar_url ?? '',
    recipient_id: target.created_by_id,
    recipient_name: target.display_name,
    status: 'pending',
  });
  return { ok: true, message: 'Request sent to ' + target.display_name + '.', rider: target };
}

export const findByCode = (state: RedlineState, code: string) =>
  state.riders.find((r) => (r.friend_code || '').toUpperCase() === code.trim().toUpperCase()) ?? null;
