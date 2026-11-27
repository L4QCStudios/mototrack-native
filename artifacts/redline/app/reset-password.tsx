import { useSignIn } from '@clerk/expo';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { AuthShell, clerkMsg, finalizeNav } from '@/components/auth';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';

export default function Reset() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const { signIn, fetchStatus } = useSignIn();
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setErr(null);
    if (pw !== confirm) { warn(); setErr('Passwords do not match'); return; }
    if (signIn.status !== 'needs_new_password') {
      const v = await signIn.resetPasswordEmailCode.verifyCode({ code });
      if (v.error) { warn(); setErr(clerkMsg(v.error, 'That reset code is invalid or expired.')); return; }
    }
    const r = await signIn.resetPasswordEmailCode.submitPassword({ password: pw });
    if (r.error) { warn(); setErr(clerkMsg(r.error, 'Could not reset your password.')); return; }
    if (signIn.status === 'complete') { success(); await signIn.finalize({ navigate: finalizeNav }); }
    else if (signIn.status === 'needs_second_factor') router.replace('/mfa');
    else { success(); router.replace('/login'); }
  };
  return (
    <AuthShell eyebrow="Password reset" title="Set a new password" sub={email ? 'Enter the code sent to ' + email + '.' : 'Enter the code from your email.'}>
      <Field label="Reset code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="000000" testID="reset-code" />
      <Field label="New password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" testID="reset-pw" />
      <Field label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry testID="reset-confirm" />
      <Message text={err} />
      <Button label="Reset password" icon="check" size="lg" disabled={!code || !pw || !confirm} loading={fetchStatus === 'fetching'} onPress={submit} testID="reset-submit" />
      <Button label="Request a new code" variant="ghost" onPress={() => router.replace('/forgot-password')} />
    </AuthShell>
  );
}
