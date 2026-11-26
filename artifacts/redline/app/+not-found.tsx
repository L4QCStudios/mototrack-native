import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Button, EmptyState, ScreenTop, s } from '@/components/ui';

export default function NotFound() {
  return (
    <View style={s.screen}>
      <ScreenTop brand />
      <View style={s.content}>
        <EmptyState icon="compass" title="Off the map" description="That page doesn't exist." action={<Button label="Back home" onPress={() => router.replace('/')} />} />
      </View>
    </View>
  );
}
