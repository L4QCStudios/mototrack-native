import { useAuth, useSignIn, useUser } from '@clerk/expo';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { AuthShell, clerkMsg, finalizeNav } from '@/components/auth';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono } from '@workspace/mototrack-ui/components/native/typography';

type Method = 'totp' | 'email_code' | 'phone_code' | 'backup_code';
const LABEL: Record<Method, string> = { totp: 'Authenticator', email_code: 'Email code', phone_code: 'SMS', backup_code: 'Backup code' };

function Challenge() {
  const { signIn, fetchStatus } = useSignIn();
  const trust = signIn.status === 'needs_client_trust';
  const available = (signIn.supportedSecondFactors ?? []).map((f) => f.strategy as string).filter((x): x is Method => x in LABEL);
  const methods: Method[] = trust ? ['email_code'] : available.length ? available : ['totp'];
  const [method, setMethod] = useState<Method>(methods[0]);
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const send = async (m: Method) => {
    const r = m === 'email_code' ? await signIn.mfa.sendEmailCode() : m === 'phone_code' ? await signIn.mfa.sendPhoneCode() : { error: null };
    if (r.error) setErr(clerkMsg(r.error, 'Failed to resend code')); else if (m === 'email_code' || m === 'phone_code') setInfo('Code sent.');
  };
  const verify = async () => {
    setErr(null);
    const r = method === 'totp' ? await signIn.mfa.verifyTOTP({ code }) : method === 'email_code' ? await signIn.mfa.verifyEmailCode({ code })
      : method === 'phone_code' ? await signIn.mfa.verifyPhoneCode({ code }) : await signIn.mfa.verifyBackupCode({ code });
    if (r.error) { warn(); setErr(clerkMsg(r.error, 'Invalid verification code')); return; }
    if (signIn.status === 'complete') { success(); await signIn.finalize({ navigate: finalizeNav }); }
    else setErr('Invalid verification code');
  };
  if (!['needs_second_factor', 'needs_client_trust'].includes(signIn.status as string)) {
    return (
      <AuthShell eyebrow="Two-step" title="Nothing to verify" sub="There's no sign-in waiting for a second factor.">
        <Button label="Log in" icon="log-in" onPress={() => router.replace('/login')} />
      </AuthShell>
    );
  }
  return (
    <AuthShell eyebrow="Two-step verification" title="Confirm it's you" sub="Your account asks for a second factor before the cluster lights up.">
      {methods.length > 1 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>{methods.map((m) => <Chip key={m} label={LABEL[m]} active={m === method} onPress={() => { setMethod(m); setCode(''); setInfo(null); }} />)}</View> : null}
      {method === 'phone_code' ? <Message tone="warn" text="SMS codes depend on your auth provider's plan and may be unavailable. Use an authenticator or backup code if it doesn't arrive." /> : null}
      {(method === 'email_code' || method === 'phone_code') ? <Button label="Send code" variant="outline" icon="send" onPress={() => send(method)} /> : null}
      <Field label={LABEL[method]} value={code} onChangeText={setCode} keyboardType={method === 'backup_code' ? 'default' : 'number-pad'} autoCapitalize="none" placeholder={method === 'backup_code' ? 'xxxxxxxx' : '000000'} testID="mfa-code" />
      <Message text={err} />
      <Message tone="ok" text={info} />
      <Button label={fetchStatus === 'fetching' ? 'Verifying...' : 'Verify'} icon="shield" size="lg" disabled={!code} onPress={verify} testID="mfa-verify" />
      <Button label="Start over" variant="ghost" onPress={() => { signIn.reset(); router.replace('/login'); }} />
    </AuthShell>
  );
}

function Manage() {
  const { user } = useUser();
  const [totp, setTotp] = useState<{ secret?: string; uri?: string } | null>(null);
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); try { await fn(); } catch (e) { warn(); setErr(clerkMsg(e, 'Two-step is not enabled for this app yet.')); } finally { setBusy(false); } };
  return (
    <AuthShell eyebrow="Security" title="Two-step sign-in" sub="Add an authenticator app so a stolen password isn't enough.">
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Caps>Authenticator</Caps>
        <Text style={[s.caps, { color: user.totpEnabled ? C.orange : undefined }]}>{user.totpEnabled ? 'On' : 'Off'}</Text>
      </View>
      {user.totpEnabled ? (
        <>
          <Button label="Turn off authenticator" variant="danger" icon="shield-off" loading={busy} onPress={() => run(async () => { await user.disableTOTP(); await user.reload(); success(); })} />
          <Button label="New backup codes" variant="outline" icon="key" loading={busy} onPress={() => run(async () => { const b = await user.createBackupCode(); setBackup(b.codes); })} />
        </>
      ) : totp ? (
        <>
          {totp.uri ? <View style={{ alignItems: 'center' }}>
            <QRCode value={totp.uri} size={M.mapHeight} color={C.asphalt} backgroundColor={C.chalk}
              // Four quiet modules even for the smallest (21-module) symbol.
              quietZone={M.mapHeight * 4 / 21} ecl="M" testID="totp-qr"
              onError={() => queueMicrotask(() => setErr('QR code unavailable. Enter the setup key below.'))} />
          </View> : null}
          <Body muted>QR generated on this device. Scan with your authenticator, or enter this key:</Body>
          <Mono size={T.h3.size} accent>{totp.secret}</Mono>
          <Button label="Copy key" variant="ghost" icon="copy" onPress={() => Clipboard.setStringAsync(totp.secret ?? '')} />
          <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" testID="totp-code" />
          <Button label="Confirm" icon="check" loading={busy} disabled={code.length < 6} onPress={() => run(async () => { await user.verifyTOTP({ code }); await user.reload(); setTotp(null); setCode(''); success(); })} />
        </>
      ) : (
        <Button label="Set up authenticator" icon="shield" loading={busy} onPress={() => run(async () => { const r = await user.createTOTP(); setTotp({ secret: r.secret, uri: r.uri }); })} testID="totp-setup" />
      )}
      {backup ? <View style={{ gap: space['1'] }}><Caps>Store these somewhere safe</Caps>{backup.map((c) => <Mono key={c} size={T.h3.size}>{c}</Mono>)}</View> : null}
      <Message text={err} />
      <Body muted>SMS codes aren't offered: phone sign-in isn't supported by this app's auth provider.</Body>
    </AuthShell>
  );
}

export default function Mfa() {
  const { isSignedIn } = useAuth();
  return isSignedIn ? <Manage /> : <Challenge />;
}
