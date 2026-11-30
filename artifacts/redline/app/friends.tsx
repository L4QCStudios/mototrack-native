import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { FriendQrCard, ScanSheet } from '@/components/crew';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { success, tap, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { C, FONTS, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { Avatar, ScreenTop, SignInCTA, content } from '@/components/ui';
import { findByCode, sendCrewRequest } from '@/lib/crew';
import { errMsg, useRedline, useRefreshConnectionsOnFocus, useWrite } from '@/lib/data';
import { extractCode, isDemo } from '@/lib/geo';
import type { Rider } from '@/lib/types';


export default function Friends() {
  const st = useRedline();
  useRefreshConnectionsOnFocus();
  const { create, update, remove } = useWrite();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [responding, setResponding] = useState<string | null>(null);
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => {
    setCode(''); setSearch(''); setMsg(null); setBusy(false); setResponding(null); setScan(false);
    return () => { lookup.current?.abort(); };
  }, [st.uid]);

  const send = async (targetOrCode: Rider | null | string) => {
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    setBusy(true); setMsg(null);
    try {
      const target = typeof targetOrCode === 'string'
        ? await findByCode(st, extractCode(targetOrCode), controller.signal) : targetOrCode;
      if (controller.signal.aborted) return;
      const r = await sendCrewRequest(st, create, target);
      if (controller.signal.aborted) return;
      setMsg({ text: r.message, ok: r.ok }); r.ok ? success() : warn();
      if (r.ok) setCode('');
    } catch (e) { if (!controller.signal.aborted) { warn(); setMsg({ text: errMsg(e, 'Could not send that request.'), ok: false }); } }
    finally { if (!controller.signal.aborted) setBusy(false); }
  };
  const byCode = (raw: string) => send(raw);
  const respond = async (id: string, accept: boolean) => {
    if (responding) return;
    setResponding(id); setMsg(null);
    try {
      if (accept) await update('Friendship', id, { status: 'accepted' });
      else await remove('Friendship', id);
      success();
      setMsg({ text: accept ? 'Rider added to your crew.' : 'Crew request declined.', ok: true });
    } catch (e) {
      warn(); setMsg({ text: errMsg(e, 'Could not update the crew request. Please retry.'), ok: false });
    } finally { setResponding(null); }
  };
  const crew = st.crewIds.map((id) => st.riderByUser.get(id)).filter((r): r is Rider => !!r);
  const needle = search.trim().toLowerCase();
  const known = st.riders.filter((r) => r.created_by_id !== st.uid && !st.relation(r.created_by_id))
    .filter((r) => !needle || [r.display_name, r.handle, r.region].join(' ').toLowerCase().includes(needle)).slice(0, 12);

  const Row = ({ r, right }: { r: Rider; right?: React.ReactNode }) => (
    <Pressable onPress={() => { tap(); router.push({ pathname: '/riders/[riderId]', params: { riderId: r.id } }); }} style={({ pressed }) => [s.row, { paddingVertical: space['2'], minHeight: M.touch }, pressed && { opacity: 0.7 }]}>
      <Avatar name={r.display_name} url={r.avatar_url} />
      <View style={{ flex: 1 }}>
        <Text style={s.label} numberOfLines={1}>{r.display_name}{isDemo(r) ? '  · demo' : ''}</Text>
        <Text style={s.hint} numberOfLines={1}>{[r.handle ? '@' + r.handle : null, r.region].filter(Boolean).join(' · ')}</Text>
      </View>
      {right ?? <Feather name="chevron-right" size={M.icon} color={C.muted} />}
    </Pressable>
  );

  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Home" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <PageHeader eyebrow="Your crew" title="Ride with your people" description="Scan a code, share your link, or search by name. No follower counts — just riders you actually ride with."
          actions={st.uid ? <Button label="Scan a code" icon="maximize" size="sm" onPress={() => setScan(true)} testID="scan-code" /> : undefined} />
        {msg ? <Message tone={msg.ok ? 'ok' : 'error'} text={msg.text} /> : null}
        {st.isLoading ? <LoadingBlock label="Loading crew…" /> : !st.uid ? <SignInCTA text="Sign in to build your crew" /> : (
          <>
            {st.me ? <FriendQrCard rider={st.me} /> : <Panel><Body muted>Your rider profile is still loading.</Body></Panel>}
            <Panel style={{ gap: space['3'] }}>
              <Caps style={{ color: C.chalk }}>Add by code</Caps>
              <View style={{ flexDirection: 'row', gap: space['3'], alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}><Field value={code} onChangeText={setCode} placeholder="RDL-XXXX" autoCapitalize="characters" autoCorrect={false} testID="code-input" onSubmitEditing={() => code.trim() && byCode(code)} /></View>
                <Button label="Add" icon="user-plus" disabled={!code.trim() || busy} loading={busy} onPress={() => byCode(code)} testID="code-add" />
              </View>
            </Panel>
            {st.pendingIn.length > 0 ? (
              <Panel glow style={{ gap: space['2'] }}>
                <Caps style={{ color: C.chalk }}>Crew requests</Caps>
                {st.pendingIn.map((f) => (
                  <View key={f.id} style={[s.row, { paddingVertical: space['2'] }]}>
                    <Avatar name={f.requester_name} url={f.requester_avatar} size={M.avatarSmall} />
                    <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{f.requester_name ?? 'Rider'}</Text>
                    <Button size="sm" label="Accept" disabled={!!responding} loading={responding === f.id} onPress={() => { void respond(f.id, true); }} testID={'accept-' + f.id} />
                    <Button size="sm" label="Decline" variant="outline" disabled={!!responding} onPress={() => { void respond(f.id, false); }} testID={'decline-' + f.id} />
                  </View>
                ))}
              </Panel>
            ) : null}
            <Panel style={{ gap: space['1'] }}>
              <Caps style={{ color: C.chalk }}>Your crew ({crew.length})</Caps>
              {crew.length === 0 ? <Body muted>Nobody yet. Share your code at the next coffee stop.</Body> : crew.map((r) => <Row key={r.id} r={r} />)}
              {st.pendingOut.length ? <Text style={[s.hint, { marginTop: space['2'] }]}>{st.pendingOut.length} request{st.pendingOut.length > 1 ? 's' : ''} waiting on the other rider.</Text> : null}
            </Panel>
            <Panel style={{ gap: space['2'] }}>
              <Caps style={{ color: C.chalk }}>Riders you may know</Caps>
              <View style={[s.row, s.input, { gap: space['2'] }]}>
                <Feather name="search" size={M.icon} color={C.muted} />
                <TextInput value={search} onChangeText={setSearch} placeholder="Search by name, handle or region" placeholderTextColor={C.muted} selectionColor={C.orange}
                  style={{ flex: 1, color: C.chalk, fontFamily: FONTS.body, fontSize: T.body.size, paddingVertical: space['3'] }} testID="rider-search" />
              </View>
              {known.length === 0 ? <Body muted>No riders match that search.</Body> : known.map((r) => (
                <Row key={r.id} r={r} right={<Button size="sm" label="Add" variant="soft" onPress={() => send(r)} />} />
              ))}
            </Panel>
          </>
        )}
      </KeyboardAwareScrollViewCompat>
      <ScanSheet open={scan} onClose={() => setScan(false)} onCode={byCode} />
    </View>
  );
}
