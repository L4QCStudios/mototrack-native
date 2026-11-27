import { Feather } from '@expo/vector-icons';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import colors, { FONTS } from '@/constants/colors';
import { useColors } from '@/hooks/useColors';

const C = colors.dark;

function NativeTabLayout() {
  const t = useColors();
  return (
    <NativeTabs tintColor={t.primary}>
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

function RecordIcon({ focused }: { focused: boolean }) {
  const t = useColors();
  return (
    <View style={{ width: 46, height: 46, marginTop: -14, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }], borderWidth: 3, borderColor: C.background, opacity: focused ? 1 : 0.92 }}>
      <View style={{ transform: [{ rotate: '-45deg' }] }}><Feather name="radio" size={20} color={C.primaryForeground} /></View>
    </View>
  );
}

function ClassicTabLayout() {
  const t = useColors();
  const isIOS = Platform.OS === 'ios';
  const isWeb = Platform.OS === 'web';
  const icon = (name: keyof typeof Feather.glyphMap) => ({ color }: { color: unknown }) => <Feather name={name} size={21} color={color as string} />;
  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        sceneStyle: { flex: 1, backgroundColor: C.background },
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: C.mutedForeground,
        tabBarLabelStyle: { fontFamily: FONTS.heading, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase' },
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: isIOS ? 'transparent' : C.background,
          borderTopWidth: 1,
          borderTopColor: C.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: C.background }]} />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('activity') }} />
      <Tabs.Screen name="feed" options={{ title: 'Feed', tabBarIcon: icon('users') }} />
      <Tabs.Screen name="record" options={{ title: 'Record', tabBarIcon: ({ focused }) => <RecordIcon focused={focused} /> }} />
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
