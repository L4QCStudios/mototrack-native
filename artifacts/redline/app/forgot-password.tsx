import { useSignIn } from '@clerk/expo';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { AuthShell } from '@/components/auth';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Field } from '@workspace/mototrack-ui/components/native/input';

export default function Forgot() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { signIn, fetchStatus } = useSignIn();
  const [email, setEmail] = useState(params.email ?? '');
  const [sent, setSent] = useState(false);
  const submit = async () => {
    // Never reveal whether the account exists: always show the same message.
    const c = await signIn.create({ identifier: email.trim() });
    if (!c.error) await signIn.resetPasswordEmailCode.sendCode();
    setSent(true);
  };
  return (
    <AuthShell eyebrow="Password reset" title="Forgot your password" sub="Enter your email and we'll send a reset code.">
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" testID="forgot-email" />
      {sent ? <Message tone="ok" text="If an account exists for that email, a reset code is on its way." /> : null}
      {sent ? (
        <Button label="Enter reset code" icon="key" size="lg" onPress={() => router.push({ pathname: '/reset-password', params: { email } })} testID="to-reset" />
      ) : (
        <Button label="Send reset code" icon="mail" size="lg" disabled={!email.trim()} loading={fetchStatus === 'fetching'} onPress={submit} testID="forgot-submit" />
      )}
      <Button label="Back to log in" variant="ghost" onPress={() => router.replace('/login')} />
    </AuthShell>
  );
}
