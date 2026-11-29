import type { RedlineState } from './data';
import type { Rider } from './types';
import { listRedlineEntities } from '@workspace/api-client-react';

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

export const riderCodeParams = (code: string) => ({
  query: JSON.stringify({ friend_code: code.trim().toUpperCase() }), limit: 2,
});

/** Other riders' codes are deliberately redacted from bootstrap, not searchable locally. */
export async function findByCode(state: Pick<RedlineState, 'uid'>, code: string, signal?: AbortSignal): Promise<Rider | null> {
  if (!state.uid || !code.trim() || code.length > 128) return null;
  const page = await listRedlineEntities('Rider', riderCodeParams(code), { signal });
  // Do not pick an arbitrary person if imported legacy codes collide.
  return page.items.length === 1 ? page.items[0] as unknown as Rider : null;
}
