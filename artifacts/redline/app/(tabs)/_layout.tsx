import { Feather } from '@expo/vector-icons';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { RecordTabIcon, TabBarIcon, tabBarScreenOptions } from '@workspace/mototrack-ui/components/native/tab-bar';
import { C, M, space } from '@workspace/mototrack-ui/components/native/theme';
import { WebTabScene } from '@/components/WebTabScene';

export const unstable_settings = { anchor: 'index' };

function NativeTabLayout() {
  return (
    <NativeTabs tintColor={C.orange}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: 'gauge.with.dots.needle.33percent', selected: 'gauge.with.dots.needle.67percent' }} />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="feed">
        <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} />
        <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="record">
        <NativeTabs.Trigger.Icon sf={{ default: 'record.circle', selected: 'record.circle.fill' }} />
        <NativeTabs.Trigger.Label>Record</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="events">
        <NativeTabs.Trigger.Icon sf={{ default: 'calendar', selected: 'calendar' }} />
        <NativeTabs.Trigger.Label>Events</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="garage">
        <NativeTabs.Trigger.Icon sf={{ default: 'wrench.and.screwdriver', selected: 'wrench.and.screwdriver.fill' }} />
        <NativeTabs.Trigger.Label>Garage</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function ClassicTabLayout() {
  const isIOS = Platform.OS === 'ios';
  const isWeb = Platform.OS === 'web';
  const icon = (name: keyof typeof Feather.glyphMap) => ({ color, focused }: { color: unknown; focused: boolean }) => <TabBarIcon name={name} color={color as string} focused={focused} />;
  return (
    <Tabs
      detachInactiveScreens={false}
      screenLayout={isWeb ? ({ children }) => <WebTabScene>{children}</WebTabScene> : undefined}
      screenOptions={{
        ...tabBarScreenOptions,
        headerShown: false,
        sceneStyle: { flex: 1, backgroundColor: C.asphalt },
        tabBarStyle: {
          ...tabBarScreenOptions.tabBarStyle,
          position: 'absolute',
          backgroundColor: isIOS ? 'transparent' : C.asphalt,
          ...(isWeb ? { height: M.tabBar + space['4'] } : {}),
        },
        tabBarBackground: () =>
          isIOS ? <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: C.asphalt }]} />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('activity') }} />
      <Tabs.Screen name="feed" options={{ title: 'Feed', tabBarIcon: icon('users') }} />
      <Tabs.Screen name="record" options={{ title: 'Record', tabBarIcon: ({ focused }) => <RecordTabIcon focused={focused} /> }} />
      <Tabs.Screen name="events" options={{ title: 'Events', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="roads" options={{ href: null }} />
      <Tabs.Screen name="garage" options={{ title: 'Garage', tabBarIcon: icon('tool') }} />
    </Tabs>
  );
}

export default function TabLayout() {
  if (isLiquidGlassAvailable()) return <NativeTabLayout />;
  return <ClassicTabLayout />;
}
