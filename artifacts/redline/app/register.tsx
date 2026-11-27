import { useSignUp } from '@clerk/expo';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AuthShell, Divider, GoogleButton, clerkMsg, finalizeNav } from '@/components/auth';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { C, FONTS, M, s, space, T } from '@workspace/mototrack-ui/components/native/theme';

export default function Register() {
  const { signUp, fetchStatus } = useSignUp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const busy = fetchStatus === 'fetching';

  const submit = async () => {
    setErr(null);
    if (password !== confirm) { warn(); setErr('Passwords do not match'); return; }
    const { error } = await signUp.password({ emailAddress: email.trim(), password });
    if (error) { warn(); setErr(clerkMsg(error, 'Registration failed')); return; }
    const sent = await signUp.verifications.sendEmailCode();
    if (sent.error) { warn(); setErr(clerkMsg(sent.error, 'Registration failed')); return; }
    setStep('code');
  };
  const verify = async () => {
    setErr(null);
    const { error } = await signUp.verifications.verifyEmailCode({ code });
    if (error) {
      const m = clerkMsg(error, 'Invalid verification code');
      if (/already.*verified/i.test(m)) { setInfo(email + ' is already verified. Sign in to continue.'); return; }
      warn(); setErr(m); return;
    }
    if (signUp.status === 'complete') { success(); await signUp.finalize({ navigate: finalizeNav }); }
    else setErr('Invalid verification code');
  };
  const resend = async () => {
    const { error } = await signUp.verifications.sendEmailCode();
    if (error) setErr(clerkMsg(error, 'Failed to resend code'));
    else { success(); setInfo('Code sent. Check your email for the new code.'); }
  };

  if (step === 'code') {
    return (
      <AuthShell eyebrow="Verify email" title="Check your inbox" sub={'We sent a 6-digit code to ' + email + '.'}>
        <Field label="Code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" placeholder="000000" testID="otp" style={{ fontFamily: FONTS.mono, fontSize: T.h2.size, textAlign: 'center' }} />
        <Message text={err} />
        <Message tone="ok" text={info} />
        <Button label={busy ? 'Verifying...' : 'Verify'} icon="check" size="lg" disabled={code.length !== 6} loading={busy} onPress={verify} testID="otp-verify" />
        <Button label="Resend" variant="ghost" onPress={resend} />
        {info?.includes('already verified') ? <Button label="Sign in" variant="outline" onPress={() => router.replace('/login')} /> : null}
        <View nativeID="clerk-captcha" />
      </AuthShell>
    );
  }
  return (
    <AuthShell eyebrow="Join the crew" title="Create your account" sub="Log rides, keep a garage and cheer on the people you ride with.">
      <GoogleButton />
      <Divider />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" testID="reg-email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder="At least 8 characters" testID="reg-password" />
      <Field label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" testID="reg-confirm" />
      <Message text={err} />
      <Button label="Create account" icon="user-plus" size="lg" disabled={!email || !password || !confirm} loading={busy} onPress={submit} testID="reg-submit" />
      <View style={[s.row, { justifyContent: 'center', gap: space['2'] }]}>
        <Text style={s.hint}>Already riding with us?</Text>
        <Pressable accessibilityRole="link" onPress={() => router.replace('/login')} style={{ minHeight: M.touch, minWidth: M.touch, justifyContent: 'center' }}><Text style={[s.label, { color: C.orange }]}>Log in</Text></Pressable>
      </View>
      <View nativeID="clerk-captcha" />
    </AuthShell>
  );
}
