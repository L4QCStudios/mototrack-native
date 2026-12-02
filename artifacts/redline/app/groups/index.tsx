import { router } from 'expo-router';
import { CommunityScreeningNotice } from '@/components/community';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { SocialGroup } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Heading, Mono } from '@workspace/mototrack-ui/components/native/typography';
import { GroupChip, useSocial, useSocialAct, when } from '@/components/social';
import { Avatar, ErrorState, ScreenTop, SignInCTA, content } from '@/components/ui';
import { errMsg } from '@/lib/data';
import { duration, fmtNum } from '@/lib/geo';
import { groupJoinCommand, GROUP_INVITE_INPUT_PROPS } from '@/lib/group-invites';
import { trCount } from '@/lib/localization/runtime';

function GroupRow({ g }: { g: SocialGroup }) {
  return (
    <Panel style={{ gap: space['3'] }} onPress={() => router.push({ pathname: '/groups/[groupId]', params: { groupId: g.id } })} testID={'group-' + g.id}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Heading level={3}>{g.name}</Heading>
        <GroupChip />
      </View>
      <View style={{ flexDirection: 'row', gap: space['1'] }}>
        {g.members.slice(0, 6).map((m) => <Avatar key={m.user_id} name={m.name} url={m.avatar ?? undefined} size={M.avatarSmall} />)}
      </View>
      <Text style={s.hint}>
        <Mono size={T.label.size} accent>{fmtNum(g.distance_mi, 1)}</Mono><Text style={s.unit}> mi</Text>
        {'  ·  '}{duration(g.duration_min)}{'  ·  '}{trCount('riders', g.members.length)}{g.status !== 'confirmed' ? '  ·  ' + g.status : ''}
      </Text>
    </Panel>
  );
}

export default function Groups() {
  const social = useSocial();
  const { act, busy } = useSocialAct();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const d = social.data;
  const respond = async (g: SocialGroup, decision: 'confirmed' | 'declined') => {
    setErr(null);
    try { await act({ kind: 'group.respond', target_id: g.id, decision }, decision + g.id); success(); }
    catch (e) { warn(); setErr(errMsg(e, 'Could not send your answer.')); }
  };
  const create = async () => {
    setErr(null);
    try {
      const r = await act({ kind: 'group.create', name: name.trim() || undefined }, 'create');
      success(); setName('');
      if (r.id) router.push({ pathname: '/groups/[groupId]', params: { groupId: r.id } });
    } catch (e) { warn(); setErr(errMsg(e, 'Could not start the group ride.')); }
  };
  const join = async () => {
    if (!code.trim()) return;
    setErr(null);
    try {
      const r = await act(groupJoinCommand(code), 'join');
      success(); setCode('');
      if (r.id) router.push({ pathname: '/groups/[groupId]', params: { groupId: r.id } });
    } catch (e) { warn(); setErr(errMsg(e, 'That code did not work. Check it with the host.')); }
  };
  const unread = (d?.notifications ?? []).filter((n) => !n.read);
  return (
    <View style={s.screen}>
      <ScreenTop back />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <PageHeader eyebrow="Group rides" title="Ride together" description="Start a group ride with a code, or confirm rides we think you shared. Nobody is tagged without saying yes." />
        {!social.uid ? <SignInCTA text="Sign in to ride as a group" /> : social.isError ? <ErrorState onRetry={social.refetch} error={social.error} /> : !d ? (
          <View style={{ gap: space['3'] }}><Skeleton h={120} /><Skeleton h={120} /></View>
        ) : (
          <>
            <Message text={err} />
            {unread.length > 0 ? (
              <Panel style={{ gap: space['3'] }}>
                <Caps style={{ color: C.chalk }}>Updates</Caps>
                {unread.slice(0, 5).map((n) => (
                  <View key={n.id} style={s.row}>
                    <View style={{ flex: 1 }}><Body>{n.message}</Body><Text style={s.hint}>{when(n.created_at)}</Text></View>
                    <Button size="sm" variant="ghost" label="Dismiss" loading={busy === 'n' + n.id} onPress={() => { void act({ kind: 'notification.read', target_id: n.id }, 'n' + n.id).catch(() => warn()); }} />
                  </View>
                ))}
              </Panel>
            ) : null}
            {d.suggestions.map((g) => (
              <Panel key={g.id} glow style={{ gap: space['3'] }} testID={'suggestion-' + g.id}>
                <Caps style={{ color: C.chalk }}>Group ride?</Caps>
                <Heading level={3}>{g.prompt ?? 'Looks like you rode together. Confirm?'}</Heading>
                {g.expires_at ? <Text style={s.hint}>Expires {when(g.expires_at)}</Text> : null}
                <View style={{ flexDirection: 'row', gap: space['3'] }}>
                  <Button label="Confirm" icon="check" onPress={() => respond(g, 'confirmed')} loading={busy === 'confirmed' + g.id} disabled={!!busy} style={{ flex: 1 }} />
                  <Button label="Not me" variant="outline" onPress={() => respond(g, 'declined')} loading={busy === 'declined' + g.id} disabled={!!busy} style={{ flex: 1 }} />
                </View>
              </Panel>
            ))}
            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>Start a group ride</Caps>
              <CommunityScreeningNotice privateOption={false} />
              <Field label="Name (optional)" value={name} onChangeText={setName} placeholder="Saturday canyon crew" testID="group-name" />
              <Button label="Start and get invite code" icon="users" onPress={create} loading={busy === 'create'} testID="group-create" />
            </Panel>
            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>Join with a code</Caps>
              <Field label="Invite code" value={code} onChangeText={setCode} {...GROUP_INVITE_INPUT_PROPS} placeholder="From the host's QR or link" testID="group-code" />
              <Button label="Join group ride" variant="outline" icon="log-in" onPress={join} loading={busy === 'join'} disabled={!code.trim()} testID="group-join" />
            </Panel>
            <Caps style={{ color: C.chalk }}>Your group rides</Caps>
            {d.groups.length === 0 ? <EmptyState icon="users" title="No group rides yet" description="Start one above and share the code before you roll out." /> : d.groups.map((g) => <GroupRow key={g.id} g={g} />)}
          </>
        )}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}
