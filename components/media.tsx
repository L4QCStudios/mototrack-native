import { useAuth } from '@clerk/expo';
import { Image, type ImageProps } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { isInternalMedia, mediaUrl } from '@/lib/geo';

const TOKEN_TTL_MS = 45000;

/**
 * Native-only bearer token for protected media. Keyed to the signed-in identity:
 * any identity change clears the token immediately. Tokens are never logged.
 */
export function useMediaToken(needed: boolean) {
  const { isLoaded, userId, getToken } = useAuth();
  const [state, setState] = useState<{ owner: string | null; token: string | null; at: number }>({ owner: null, token: null, at: 0 });
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const active = needed && Platform.OS !== 'web' && isLoaded && !!userId;
  const fresh = state.owner === userId && !!state.token && Date.now() - state.at < TOKEN_TTL_MS;
  useEffect(() => {
    if (!active) { setState((p) => (p.token ? { owner: null, token: null, at: 0 } : p)); return; }
    if (fresh) {
      const id = setTimeout(() => setState((p) => ({ ...p, at: 0 })), TOKEN_TTL_MS - (Date.now() - state.at));
      return () => clearTimeout(id);
    }
    let live = true;
    getTokenRef.current().then(
      (tk) => { if (live) setState({ owner: userId ?? null, token: tk ?? null, at: Date.now() }); },
      () => { if (live) setState({ owner: null, token: null, at: 0 }); },
    );
    return () => { live = false; };
  }, [active, fresh, userId, state.at]);
  return state.owner === userId ? state.token : null;
}

export function useMediaSource(u?: string | null): ImageProps['source'] | null {
  const internal = isInternalMedia(u);
  const { isLoaded, userId } = useAuth();
  const token = useMediaToken(internal);
  const uri = mediaUrl(u);
  if (!uri) return null;
  if (!internal) return { uri };
  if (Platform.OS === 'web') return { uri }; // same-origin path, browser cookies attach
  if (!isLoaded) return null;
  if (!userId) return { uri }; // guest: server serves public media only, no credentials sent
  if (!token) return null; // signed in without a token: fail closed
  return { uri, headers: { Authorization: 'Bearer ' + token } };
}

type Props = Omit<ImageProps, 'source'> & { uri?: string | null };

/** Renders internal (protected) media with auth; external images unchanged. */
export function MediaImage({ uri, ...rest }: Props) {
  const internal = isInternalMedia(uri);
  const source = useMediaSource(uri);
  if (!source) return <Image {...rest} source={null} />;
  return <Image {...rest} source={source} cachePolicy={internal ? 'none' : rest.cachePolicy} />;
}
