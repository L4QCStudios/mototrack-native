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
import { ActivityIndicator, Platform, View } from 'react-native';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import colors from '@/constants/colors';
import { InterstitialHost } from '@/components/usage';
import { SettingsProvider } from '@/lib/theme';
import { UsageProvider } from '@/lib/usage';
import { RecordingProvider } from '@/lib/recording/provider';
import { setRecordingOwner } from '@/lib/recording/runtime';
import { RideRemindersProvider } from '@/lib/reminders/provider';

SplashScreen.preventAutoHideAsync();

const domain = process.env.EXPO_PUBLIC_DOMAIN;
// API paths are already routed ahead of Metro on the Expo hostname. Browser calls
// must stay same-origin so Clerk's session cookie is sent, rather than reaching
// the separate native API hostname without the browser's session cookie.
if (Platform.OS === 'web') setBaseUrl(null);
else if (domain) setBaseUrl(/^https?:\/\//.test(domain) ? domain : 'https://' + domain);
const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';
const proxyUrl = process.env.EXPO_PUBLIC_CLERK_PROXY_URL || undefined;

const navTheme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.dark.background, card: colors.dark.background, text: colors.dark.foreground, border: colors.dark.border } };

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30000, refetchOnWindowFocus: false, retry: 1 } } });

/** Attaches the Clerk session token to every generated API call and refreshes data when auth flips. */
function AuthBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, userId, getToken } = useAuth();
  const previousUserId = useRef<string | null | undefined>(undefined);
  const [readyFor, setReadyFor] = React.useState<string | null | undefined>(undefined);
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  useEffect(() => {
    if (!isLoaded) return;
    const identity = userId ?? null;
    setAuthTokenGetter(Platform.OS === 'web' ? null : async () => {
      if (!domain) throw Object.assign(new Error('The API address is missing from this build.'), { name: 'ApiConfigurationError' });
      if (!identity) return null;
      const token = await getTokenRef.current();
      if (!token) throw Object.assign(new Error('Please sign in again to reconnect.'), { status: 401 });
      return token;
    });
    if (previousUserId.current !== undefined && previousUserId.current !== identity) {
      // Stop old-account capture even while the authenticated UI is remounting.
      void setRecordingOwner(identity);
      // Cancel first: a late old-account response must not repopulate the cache.
      void queryClient.cancelQueries();
      queryClient.clear();
    } else if (previousUserId.current === undefined) {
      void queryClient.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() });
    }
    previousUserId.current = identity;
    setReadyFor(identity);
    return () => setAuthTokenGetter(null);
  }, [isLoaded, userId]);
  if (!isLoaded || readyFor !== (userId ?? null)) {
    return <View style={{ flex: 1, backgroundColor: colors.dark.background, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.dark.primary} /></View>;
  }
  return children;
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
      <Stack.Screen name="upgrade" />
      <Stack.Screen name="discovery" />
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
              <AuthBridge>
               <RecordingProvider>
               <RideRemindersProvider>
              <UsageProvider>
              <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.dark.background }}>
                <KeyboardProvider>
                  <StatusBar style="light" />
                  <ThemeProvider value={navTheme}>
                    <RootLayoutNav />
                  </ThemeProvider>
                </KeyboardProvider>
                <InterstitialHost />
              </GestureHandlerRootView>
              </UsageProvider>
               </RideRemindersProvider>
               </RecordingProvider>
              </AuthBridge>
            </SettingsProvider>
          </QueryClientProvider>
        </ClerkProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
