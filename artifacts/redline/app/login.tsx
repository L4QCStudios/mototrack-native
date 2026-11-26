import { useSignIn } from '@clerk/expo';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AuthShell, Divider, GoogleButton, clerkMsg, finalizeNav } from '@/components/auth';
import { Button, Field, Message, s, success, warn } from '@/components/ui';
import { useColors } from '@/hooks/useColors';

export default function Login() {
  const t = useColors();
  const { signIn, fetchStatus } = useSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const busy = fetchStatus === 'fetching';
  const submit = async () => {
    setErr(null);
    const { error } = await signIn.password({ emailAddress: email.trim(), password });
    if (error) { warn(); setErr(clerkMsg(error, 'Invalid email or password')); return; }
    if (signIn.status === 'complete') { success(); await signIn.finalize({ navigate: finalizeNav }); }
    else if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') router.push('/mfa');
    else setErr('Invalid email or password');
  };
  return (
    <AuthShell eyebrow="Welcome back" title="Log in to your account">
      <GoogleButton />
      <Divider />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" testID="login-email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="Your password" testID="login-password" onSubmitEditing={submit} />
      <Pressable onPress={() => router.push({ pathname: '/forgot-password', params: { email } })} hitSlop={6}>
        <Text style={[s.caps, { color: t.primary }]}>Forgot password?</Text>
      </Pressable>
      <Message text={err} />
      <Button label={busy ? 'Logging in...' : 'Log in'} icon="log-in" size="lg" onPress={submit} disabled={!email || !password} loading={busy} testID="login-submit" />
      <View style={[s.row, { justifyContent: 'center', gap: 6 }]}>
        <Text style={s.hint}>Don't have an account?</Text>
        <Pressable onPress={() => router.replace('/register')} hitSlop={6}><Text style={[s.caps, { color: t.primary }]}>Create one</Text></Pressable>
      </View>
    </AuthShell>
  );
}
