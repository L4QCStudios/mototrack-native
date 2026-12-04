import React from 'react';
import { View } from 'react-native';
import { useIsFocused } from 'expo-router';

/**
 * Keep tab state mounted, but hide inactive web scenes from keyboard users and
 * screen readers. Router's `inert` prop is not forwarded by this RN Web version.
 */
export function WebTabScene({ children }: { children: React.ReactNode }) {
  const focused = useIsFocused();
  return (
    <View
      style={{ flex: 1, display: focused ? 'flex' : 'none' }}
      accessibilityElementsHidden={!focused}
    >
      {children}
    </View>
  );
}
