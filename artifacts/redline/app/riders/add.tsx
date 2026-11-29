import { router, useLocalSearchParams } from 'expo-router';
import { getListRedlineEntitiesQueryKey, useListRedlineEntities } from '@workspace/api-client-react';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { M, s, space, T } from '@workspace/mototrack-ui/components/native/theme';
import { Mono, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { Avatar, ScreenTop, SignInCTA, content } from '@/components/ui';
import { riderCodeParams, sendCrewRequest } from '@/lib/crew';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { extractCode } from '@/lib/geo';
import type { Rider } from '@/lib/types';

export default function AddRider() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const st = useRedline();
  const { create } = useWrite();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = typeof code === 'string' ? extractCode(code) : '';
  const params = riderCodeParams(clean);
  const lookup = useListRedlineEntities('Rider', params, { query: {
    enabled: !!st.uid && !!clean && clean.length <= 128, retry: false, gcTime: 0,
    queryKey: [...getListRedlineEntitiesQueryKey('Rider', params), st.uid ?? 'guest'],
  } });
  const target = lookup.data?.items.length === 1 ? lookup.data.items[0] as unknown as Rider : null;
  const send = async () => {
    setBusy(true);
    try {
      const r = await sendCrewRequest(st, create, target);
      setMsg({ text: r.message, ok: r.ok }); r.ok ? success() : warn();
    } catch (e) { warn(); setMsg({ text: errMsg(e, 'Could not send that request.'), ok: false }); } finally { setBusy(false); }
  };
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Crew" />
      <ScrollView contentContainerStyle={content}>
        {st.isLoading || lookup.isLoading ? <LoadingBlock label="Looking up that code…" /> : !st.uid ? (
          <Button label="Sign in to add this rider" icon="log-in" onPress={() => router.push({ pathname: '/login', params: { returnTo: '/riders/add?code=' + encodeURIComponent(clean) } })} />
        ) : lookup.isError ? (
          <Panel style={{ gap: space['3'] }}><Message text={errMsg(lookup.error, 'Could not look up that code. Check your connection and try again.')} /><Button label="Try again" onPress={() => { void lookup.refetch(); }} /></Panel>
        ) : !target ? (
          <EmptyState icon="help-circle" title="Code not found" description="Ask your friend for a fresh code, or search for them by name."
            action={<Button label="Search riders" icon="search" onPress={() => router.replace('/friends')} />} />
        ) : (
          <Panel glow style={{ alignItems: 'center', gap: space['3'], paddingVertical: space['8'] }}>
            <Avatar name={target.display_name} url={target.avatar_url} size={M.avatarLarge} />
            <Heading level={1}>{target.display_name}</Heading>
            <Text style={s.hint}>{[target.handle ? '@' + target.handle : null, target.region].filter(Boolean).join(' · ')}</Text>
            {target.experience ? <Chip small label={target.experience} /> : null}
            <Mono size={T.h3.size} accent>{clean}</Mono>
            {!st.uid ? <SignInCTA text="Sign in to add riders" /> : msg?.ok ? <Button label="Request sent" icon="check" variant="soft" disabled /> : (
              <Button label="Send request" icon="user-plus" onPress={send} loading={busy} testID="send-request" />
            )}
            {msg ? <Message tone={msg.ok ? 'ok' : 'error'} text={msg.text} /> : null}
          </Panel>
        )}
      </ScrollView>
    </View>
  );
}
