import { router } from 'expo-router';
import React from 'react';
import { IconButton } from '@workspace/mototrack-ui/components/native/button';
import { useRedline } from '@/lib/data';

export function TopActions() {
  const st = useRedline();
  return (
    <>
      <IconButton icon="maximize" label="Crew QR" onPress={() => router.push('/friends')} testID="top-qr" />
      <IconButton icon={st.uid ? 'user' : 'log-in'} label={st.uid ? 'Profile' : 'Sign in'} onPress={() => router.push(st.uid ? '/profile' : '/login')} testID="top-profile" />
    </>
  );
}
