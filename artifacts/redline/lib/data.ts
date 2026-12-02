import { useQueryClient } from '@tanstack/react-query';
import {
  getGetRedlineDataQueryKey,
  getGetPersonalStatsQueryKey,
  getGetGarageQueryKey,
  getGetRedlineEntityQueryKey,
  getGetRideSocialQueryKey,
  getListRedlineEntitiesQueryKey,
  useCreateRedlineEntity,
  useDeleteRedlineEntity,
  useGetRedlineData,
  useUpdateRedlineEntity,
  useUploadRedlinePhoto,
} from '@workspace/api-client-react';
import { useAuth } from '@clerk/expo';
import { getGetCrossedRidersQueryKey, getGetRideUsageQueryKey } from '@workspace/api-client-react';
import { useCallback, useMemo, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import type {
  EventRsvp, Friendship, Motorcycle, RedEvent, Ride, RideComment, RideKudos, Rider, Road, RoadRating, User,
} from './types';

const CROSSED = getGetCrossedRidersQueryKey('')[0];
const byNewest = <T extends { created_date: string }>(a: T, b: T) => (b.created_date || '').localeCompare(a.created_date || '');

export function useRedline() {
  const { isLoaded, userId } = useAuth();
  const q = useGetRedlineData({ query: {
    queryKey: [...getGetRedlineDataQueryKey(), userId ?? 'guest'], staleTime: 15000, enabled: isLoaded,
    refetchOnWindowFocus: true, refetchInterval: 90000, refetchIntervalInBackground: false,
  } });
  // Identity-keyed queries cannot reuse another account's in-flight response.
  // The single root focus bridge refreshes stale queries on resume. Do not
  // register a refetch listener per screen (all share this same query key).
  // Never surface stale private data while auth is resolving or after an error.
  const owner = (q.data?.user as { id?: string } | null | undefined)?.id ?? null;
  const sameIdentity = (userId ?? null) === owner;
  const safeData = !isLoaded || q.isError || !sameIdentity ? undefined : q.data;
  const derived = useMemo(() => {
    const c = (safeData?.collections ?? {}) as Record<string, unknown[]>;
    const get = <T,>(k: string) => ((c[k] ?? []) as T[]);
    const user = (safeData?.user ?? null) as User | null;
    const rides = [...get<Ride>('Ride')].sort(byNewest);
    const bikes = [...get<Motorcycle>('Motorcycle')].sort(byNewest);
    const roads = [...get<Road>('Road')].sort(byNewest);
    const ratings = [...get<RoadRating>('RoadRating')].sort(byNewest);
    const riders = get<Rider>('Rider');
    const friendships = get<Friendship>('Friendship');
    const kudos = get<RideKudos>('RideKudos');
    const comments = [...get<RideComment>('RideComment')].sort((a, b) => a.created_date.localeCompare(b.created_date));
    const events = [...get<RedEvent>('Event')].sort((a, b) => (a.event_date || '').localeCompare(b.event_date || ''));
    const rsvps = get<EventRsvp>('EventRsvp');
    const uid = user?.id ?? null;
    const riderByUser = new Map<string, Rider>();
    for (const r of [...riders].sort((a, b) => a.created_date.localeCompare(b.created_date))) {
      if (!riderByUser.has(r.created_by_id)) riderByUser.set(r.created_by_id, r);
    }
    const me = uid ? riderByUser.get(uid) ?? null : null;
    const mine = (f: Friendship) => f.requester_id === uid || f.recipient_id === uid;
    const other = (f: Friendship) => (f.requester_id === uid ? f.recipient_id : f.requester_id);
    const crewIds = uid ? friendships.filter((f) => f.status === 'accepted' && mine(f)).map(other) : [];
    const pendingIn = uid ? friendships.filter((f) => f.status === 'pending' && f.recipient_id === uid) : [];
    const pendingOut = uid ? friendships.filter((f) => f.status === 'pending' && f.requester_id === uid) : [];
    const myRides = uid ? rides.filter((r) => r.created_by_id === uid) : [];
    const myBikes = uid ? bikes.filter((b) => b.created_by_id === uid) : [];
    const kudosByRide = new Map<string, RideKudos[]>();
    for (const k of kudos) kudosByRide.set(k.ride_id, [...(kudosByRide.get(k.ride_id) ?? []), k]);
    const commentsByRide = new Map<string, RideComment[]>();
    for (const k of comments) commentsByRide.set(k.ride_id, [...(commentsByRide.get(k.ride_id) ?? []), k]);
    const relation = (otherId: string) => {
      const f = friendships.find((x) => mine(x) && other(x) === otherId);
      return f ? f.status : null;
    };
    return {
      user, uid, me, rides, bikes, roads, ratings, riders, friendships, kudos, comments, events, rsvps,
      riderByUser, crewIds, pendingIn, pendingOut, myRides, myBikes, kudosByRide, commentsByRide, relation,
    };
  }, [safeData]);
  return { ...derived, cleanupProof: safeData?.device_cleanup_proof ?? null, isLoading: !isLoaded || q.isLoading || (!!q.data && !sameIdentity && !q.isError), isError: q.isError, error: q.error, refetch: () => { void q.refetch(); }, isRefetching: q.isRefetching };
}

export type RedlineState = ReturnType<typeof useRedline>;

/** Refresh social screens on entry without a GPS watcher or background polling. */
export function useRefreshConnectionsOnFocus() {
  const qc = useQueryClient();
  const { userId, isLoaded } = useAuth();
  useFocusEffect(useCallback(() => {
    if (isLoaded) void qc.invalidateQueries({ queryKey: [...getGetRedlineDataQueryKey(), userId ?? 'guest'] });
  }, [qc, userId, isLoaded]));
}

export type ErrKind = 'session' | 'permission' | 'server' | 'config' | 'offline' | 'unknown';
export function errKind(e: unknown): ErrKind {
  const x = e as { status?: number; name?: string } | null;
  if (!x) return 'unknown';
  if (x.name === 'ResponseParseError' || x.name === 'ApiConfigurationError') return 'config';
  if (x.status === 401) return 'session';
  if (x.status === 403) return 'permission';
  if (typeof x.status === 'number' && x.status >= 500) return 'server';
  if (e instanceof TypeError) return 'offline';
  return 'unknown';
}

export function errMsg(e: unknown, fallback: string) {
  const anyE = e as { data?: { error?: string }; message?: string } | null;
  const m = anyE?.data?.error;
  if (typeof m === 'string' && m && m.length <= 160) return m;
  const k = errKind(e);
  return k === 'session' ? 'Your sign-in has lapsed. Sign in again and retry.'
    : k === 'permission' ? "You don't have access to do that."
    : k === 'server' ? 'The server hit a problem. Try again in a moment.'
    : k === 'config' ? 'The app reached an unexpected server response. Try again shortly.'
    : k === 'offline' ? "Couldn't reach the server. Check your connection and retry."
    : fallback;
}

export const viewerEntityKey = (entity: string, id: string, viewer: string | null | undefined) =>
  [...getGetRedlineEntityQueryKey(entity, id), viewer ?? 'guest'];

export function useWrite() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  const viewer = userId ?? 'guest';
  const currentViewer = useRef(viewer);
  currentViewer.current = viewer;
  const c = useCreateRedlineEntity();
  // An uncertain PATCH may already have committed. Reconcile instead of replaying.
  const u = useUpdateRedlineEntity({ mutation: { retry: false } });
  const d = useDeleteRedlineEntity();
  const up = useUploadRedlinePhoto();
  const inval = (entity?: string, id?: string) => Promise.all([
    qc.invalidateQueries({ queryKey: getGetPersonalStatsQueryKey() }),
    qc.invalidateQueries({ queryKey: getGetRideUsageQueryKey() }),
    qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() }),
    qc.invalidateQueries({ queryKey: getGetGarageQueryKey() }),
    qc.invalidateQueries({ queryKey: getGetRideSocialQueryKey() }),
    qc.invalidateQueries({ queryKey: ['regional-events'] }),
    qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith('/api/redline/social/') }),
    qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith(CROSSED) }),
    ...(entity ? [qc.invalidateQueries({ queryKey: getListRedlineEntitiesQueryKey(entity) })] : []),
    ...(entity && id ? [qc.invalidateQueries({ queryKey: getGetRedlineEntityQueryKey(entity, id) })] : []),
  ]);
  return {
    create: async <T,>(entity: string, data: Record<string, unknown>) => {
      const r = await c.mutateAsync({ entity, data });
      await inval(entity);
      return r as unknown as T;
    },
    update: async (entity: string, id: string, data: Record<string, unknown>) => {
      const key = viewerEntityKey(entity, id, viewer);
      // Cancel reads begun before the PATCH so their old audience cannot win.
      await qc.cancelQueries({ queryKey: key, exact: true });
      try {
        const r = await u.mutateAsync({ entity, id, data });
        await qc.cancelQueries({ queryKey: key, exact: true });
        // A late response from account A must never repopulate a cleared cache
        // after switching to B. Never copy owner data into other viewers' keys.
        if (currentViewer.current === viewer && qc.getQueryState(key)) {
          qc.setQueryData(key, (previous: Record<string, unknown> | undefined) =>
            previous ? { ...previous, ...r } : undefined);
        }
        if (currentViewer.current === viewer) await inval(entity, id);
        return r;
      } catch (e) {
        // A lost response can hide a committed PATCH. Reconcile, don't optimistically
        // restore the requested/previous visibility or retry the mutation.
        if (currentViewer.current === viewer) await inval(entity, id).catch(() => {});
        throw e;
      }
    },
    remove: async (entity: string, id: string) => {
      await d.mutateAsync({ entity, id });
      await inval(entity, id);
    },
    upload: async (base64: string, mime: string) => {
      const r = await up.mutateAsync({ data: { base64, mime } });
      return r.file_url;
    },
  };
}
