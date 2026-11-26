import { useQueryClient } from '@tanstack/react-query';
import {
  getGetRedlineDataQueryKey,
  useCreateRedlineEntity,
  useDeleteRedlineEntity,
  useGetRedlineData,
  useUpdateRedlineEntity,
  useUploadRedlinePhoto,
} from '@workspace/api-client-react';
import { useAuth } from '@clerk/expo';
import { getGetCrossedRidersQueryKey, getGetRideUsageQueryKey } from '@workspace/api-client-react';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import type {
  EventRsvp, Friendship, Motorcycle, RedEvent, Ride, RideComment, RideKudos, Rider, Road, RoadRating, User,
} from './types';

const CROSSED = getGetCrossedRidersQueryKey('')[0];
const byNewest = <T extends { created_date: string }>(a: T, b: T) => (b.created_date || '').localeCompare(a.created_date || '');

export function useRedline() {
  const { isLoaded, userId } = useAuth();
  const qc = useQueryClient();
  const q = useGetRedlineData({ query: {
    queryKey: getGetRedlineDataQueryKey(), staleTime: 15000, enabled: isLoaded,
    refetchOnWindowFocus: true, refetchInterval: 90000, refetchIntervalInBackground: false,
  } });
  // Drop any cached private collections the moment the signed-in identity changes.
  const lastUser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isLoaded) return;
    const id = userId ?? null;
    if (lastUser.current !== undefined && lastUser.current !== id) {
      qc.removeQueries({ queryKey: getGetRedlineDataQueryKey() });
      qc.removeQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith(CROSSED) });
    }
    lastUser.current = id;
  }, [isLoaded, userId, qc]);
  // Foreground refresh: refetch when the app returns to the foreground.
  const refetchRef = useRef(q.refetch);
  refetchRef.current = q.refetch;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void refetchRef.current(); });
    return () => sub.remove();
  }, []);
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
  return { ...derived, isLoading: !isLoaded || q.isLoading || (!!q.data && !sameIdentity && !q.isError), isError: q.isError, error: q.error, refetch: () => { void q.refetch(); }, isRefetching: q.isRefetching };
}

export type RedlineState = ReturnType<typeof useRedline>;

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

export function useWrite() {
  const qc = useQueryClient();
  const c = useCreateRedlineEntity();
  const u = useUpdateRedlineEntity();
  const d = useDeleteRedlineEntity();
  const up = useUploadRedlinePhoto();
  const inval = () => Promise.all([
    qc.invalidateQueries({ queryKey: getGetRideUsageQueryKey() }),
    qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith('/api/redline/discovery') }),
    qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() }),
    qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith(CROSSED) }),
  ]);
  return {
    create: async <T,>(entity: string, data: Record<string, unknown>) => {
      const r = await c.mutateAsync({ entity, data });
      await inval();
      return r as unknown as T;
    },
    update: async (entity: string, id: string, data: Record<string, unknown>) => {
      const r = await u.mutateAsync({ entity, id, data });
      await inval();
      return r;
    },
    remove: async (entity: string, id: string) => {
      await d.mutateAsync({ entity, id });
      await inval();
    },
    upload: async (base64: string, mime: string) => {
      const r = await up.mutateAsync({ data: { base64, mime } });
      return r.file_url;
    },
  };
}
