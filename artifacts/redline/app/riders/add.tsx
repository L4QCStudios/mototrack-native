import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Avatar, Button, Chip, Display, EmptyState, LoadingBlock, Message, Mono, Panel, ScreenTop, SignInCTA, s, success, warn } from '@/components/ui';
import { findByCode, sendCrewRequest } from '@/lib/crew';
import { errMsg, useRedline, useWrite } from '@/lib/data';
import { extractCode } from '@/lib/geo';

export default function AddRider() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const st = useRedline();
  const { create } = useWrite();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = code ? extractCode(code) : '';
  const target = clean ? findByCode(st, clean) : null;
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
      <ScrollView contentContainerStyle={s.content}>
        {st.isLoading ? <LoadingBlock label="Looking up that code…" /> : !target ? (
          <EmptyState icon="help-circle" title="Code not found" description="Ask your friend for a fresh code, or search for them by name."
            action={<Button label="Search riders" icon="search" onPress={() => router.replace('/friends')} />} />
        ) : (
          <Panel glow style={{ alignItems: 'center', gap: 12, paddingVertical: 28 }}>
            <Avatar name={target.display_name} url={target.avatar_url} size={88} />
            <Display size={30}>{target.display_name}</Display>
            <Text style={s.hint}>{[target.handle ? '@' + target.handle : null, target.region].filter(Boolean).join(' · ')}</Text>
            {target.experience ? <Chip small label={target.experience} /> : null}
            <Mono size={16} accent>{target.friend_code}</Mono>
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
