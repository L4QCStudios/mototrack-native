import { useSignIn } from '@clerk/expo';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AuthShell, Divider, GoogleButton, clerkMsg, finalizeNav } from '@/components/auth';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { C, M, s, space } from '@workspace/mototrack-ui/components/native/theme';

export default function Login() {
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
      <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/forgot-password', params: { email } })} style={{ minHeight: M.touch, minWidth: M.touch, alignSelf: 'flex-start', justifyContent: 'center' }}>
        <Text style={[s.label, { color: C.orange }]}>Forgot password?</Text>
      </Pressable>
      <Message text={err} />
      <Button label={busy ? 'Logging in...' : 'Log in'} icon="log-in" size="lg" onPress={submit} disabled={!email || !password} loading={busy} testID="login-submit" />
      <View style={[s.row, { justifyContent: 'center', gap: space['2'] }]}>
        <Text style={s.hint}>Don't have an account?</Text>
        <Pressable accessibilityRole="link" onPress={() => router.replace('/register')} style={{ minHeight: M.touch, minWidth: M.touch, justifyContent: 'center' }}><Text style={[s.label, { color: C.orange }]}>Create one</Text></Pressable>
      </View>
    </AuthShell>
  );
}
