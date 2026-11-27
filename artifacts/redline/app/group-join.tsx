import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { space, s } from '@workspace/mototrack-ui/components/native/theme';
import { Body } from '@workspace/mototrack-ui/components/native/typography';
import { useSocial, useSocialAct } from '@/components/social';
import { ScreenTop, SignInCTA, content } from '@/components/ui';
import { errMsg } from '@/lib/data';

/** Invite landing. Never auto-joins: the signed-in rider taps Join. */
export default function GroupJoin() {
  const params = useLocalSearchParams<{ code?: string }>();
  const social = useSocial();
  const { act, busy } = useSocialAct();
  const [code, setCode] = useState(String(params.code ?? '').toUpperCase());
  const [err, setErr] = useState<string | null>(null);
  const join = async () => {
    setErr(null);
    try {
      const r = await act({ kind: 'group.join', code: code.trim() }, 'join');
      success();
      if (r.id) router.replace({ pathname: '/groups/[groupId]', params: { groupId: r.id } });
      else router.replace('/groups');
    } catch (e) { warn(); setErr(errMsg(e, 'That invite did not work. It may have expired.')); }
  };
  return (
    <View style={s.screen}>
      <ScreenTop back />
      <View style={content}>
        <PageHeader eyebrow="Group ride invite" title="Ride with the group" description="Joining tags your saved ride into this group ride. Your ride still saves and counts as your own." />
        {!social.uid ? <SignInCTA text="Sign in to join this group ride" /> : (
          <Panel style={{ gap: space['3'] }}>
            <Field label="Invite code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" testID="join-code" />
            <Body muted>Only confirmed riders see each other's shared routes, trimmed by everyone's privacy zones.</Body>
            <Message text={err} />
            <Button label="Join group ride" icon="users" onPress={join} loading={busy === 'join'} disabled={!code.trim()} testID="join-run" />
            <Button label="Not now" variant="ghost" onPress={() => router.replace('/feed')} />
          </Panel>
        )}
      </View>
    </View>
  );
}
