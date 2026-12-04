import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Button } from '@/lib/mototrack-ui/src/components/native/button';
import { EmptyState } from '@/lib/mototrack-ui/src/components/native/empty-state';
import { s } from '@/lib/mototrack-ui/src/components/native/theme';
import { ScreenTop, content } from '@/components/ui';

export default function NotFound() {
  return (
    <View style={s.screen}>
      <ScreenTop brand />
      <View style={content}>
        <EmptyState icon="compass" title="Off the map" description="That page doesn't exist." action={<Button label="Back home" onPress={() => router.replace('/')} />} />
      </View>
    </View>
  );
}
