import { ClerkProvider, useAuth } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold } from '@expo-google-fonts/rajdhani';
import { SpaceMono_400Regular, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getGetRedlineDataQueryKey, setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import colors from '@/constants/colors';
import { SettingsProvider } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

const domain = process.env.EXPO_PUBLIC_DOMAIN;
if (domain) setBaseUrl('https://' + domain);
const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';
const proxyUrl = process.env.EXPO_PUBLIC_CLERK_PROXY_URL || undefined;

const navTheme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.dark.background, card: colors.dark.background, text: colors.dark.foreground, border: colors.dark.border } };

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30000, refetchOnWindowFocus: false, retry: 1 } } });

/** Attaches the Clerk session token to every generated API call and refreshes data when auth flips. */
function AuthBridge() {
  const { isLoaded, userId, getToken } = useAuth();
  const previousUserId = useRef<string | null | undefined>(undefined);
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  useEffect(() => {
    setAuthTokenGetter(async () => {
      try { return (await getTokenRef.current()) ?? null; } catch { return null; }
    });
    return () => setAuthTokenGetter(null);
  }, []);
  useEffect(() => {
    if (!isLoaded) return;
    if (previousUserId.current !== undefined && previousUserId.current !== userId) {
      // Do not retain the previous account's private crew or profile state.
      void queryClient.resetQueries({ queryKey: getGetRedlineDataQueryKey() });
    } else {
      void queryClient.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() });
    }
    previousUserId.current = userId;
  }, [isLoaded, userId]);
  return null;
}

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.dark.background }, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="login" options={{ animation: 'fade_from_bottom' }} />
      <Stack.Screen name="register" />
      <Stack.Screen name="forgot-password" />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="mfa" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
    Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold,
    SpaceMono_400Regular, SpaceMono_700Bold,
  });
  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache} proxyUrl={proxyUrl}>
          <QueryClientProvider client={queryClient}>
            <SettingsProvider>
              <AuthBridge />
              <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.dark.background }}>
                <KeyboardProvider>
                  <StatusBar style="light" />
                  <ThemeProvider value={navTheme}>
                    <RootLayoutNav />
                  </ThemeProvider>
                </KeyboardProvider>
              </GestureHandlerRootView>
            </SettingsProvider>
          </QueryClientProvider>
        </ClerkProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
