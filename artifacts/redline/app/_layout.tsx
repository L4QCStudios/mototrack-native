import { ClerkProvider, useAuth, useSession } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getGetRedlineDataQueryKey, setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppState, Platform, View } from 'react-native';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { InterstitialHost } from '@/components/usage';
import { SettingsProvider } from '@/lib/theme';
import { UsageProvider } from '@/lib/usage';
import { SubscriptionProvider } from '@/lib/revenuecat';
import { RecordingProvider } from '@/lib/recording/provider';
import { OutboxProvider } from '@/lib/recording/outbox-provider';
import { RevokedAccountGuard } from '@/components/revoked-account';
import { setRecordingOwner } from '@/lib/recording/runtime';
import { RideRemindersProvider } from '@/lib/reminders/provider';
import { C, space } from '@workspace/mototrack-ui/components/native/theme';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Body } from '@workspace/mototrack-ui/components/native/typography';
import { BrandedLoading, StartupOverlay, handOffBootPlaceholder } from '@/components/startup';
import { useStartupFonts } from '@/lib/startup-fonts';
import { bindNativeQueryFocus } from '@/lib/power-policy';
import { PresentationProvider } from '@/lib/presentation';
import { AppTourProvider } from '@/lib/app-tour';
import { LocalizationProvider } from '@/lib/localization/provider';
import { useLocaleSnapshot } from '@/lib/localization/runtime';

export const unstable_settings = { anchor: '(tabs)' };

SplashScreen.preventAutoHideAsync();

const domain = process.env.EXPO_PUBLIC_DOMAIN;
// API paths are already routed ahead of Metro on the Expo hostname. Browser calls
// must stay same-origin so Clerk's session cookie is sent, rather than reaching
// the separate native API hostname without the browser's session cookie.
if (Platform.OS === 'web') setBaseUrl(null);
else if (domain) setBaseUrl(/^https?:\/\//.test(domain) ? domain : 'https://' + domain);
const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';
const proxyUrl = process.env.EXPO_PUBLIC_CLERK_PROXY_URL || undefined;

const navTheme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: C.asphalt, card: C.asphalt, text: C.chalk, border: C.border } };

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
    return <BrandedLoading label="Opening MotoTrack" />;
  }
  return children;
}

function RootLayoutNav() {
  const locale = useLocaleSnapshot();
  const { isSignedIn } = useAuth();
  const { session } = useSession();
  // Remove completed auth screens from history even for reset/MFA/deep-link
  // chains whose return destination was never in the stack. Keep pending tasks.
  const completingAuth = !isSignedIn || !session || !!session.currentTask;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.asphalt }, animation: locale.direction === 'rtl' ? 'slide_from_left' : 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Protected guard={completingAuth}>
        <Stack.Screen name="login" options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Screen name="mfa" />
      <Stack.Screen name="upgrade" />
      <Stack.Screen name="discovery" />
    </Stack>
  );
}

/** Expo Router's inherited route-loading surface in supported runtime modes. */
export function SuspenseFallback() {
  return <BrandedLoading label="Opening MotoTrack" />;
}

export default function RootLayout() {
  const locale = useLocaleSnapshot();
  const fonts = useStartupFonts();
  const [startupReady, setStartupReady] = useState(false);
  const finishStartup = useCallback(() => setStartupReady(true), []);
  useEffect(() => {
    if (Platform.OS !== 'web') return bindNativeQueryFocus(AppState, focused => focusManager.setFocused(focused));
  }, []);
  useEffect(() => {
    // A failed font must not leave the native splash or static web logo indefinitely.
    if (fonts.ready || fonts.error) void SplashScreen.hideAsync().catch(() => {});
  }, [fonts.ready, fonts.error]);
  if (fonts.error) return (
    <View onLayout={handOffBootPlaceholder}
      style={{ flex: 1, backgroundColor: C.asphalt, justifyContent: 'center', padding: space['6'], gap: space['4'] }}>
      <Body>Some app icons could not load. Check your connection and try again.</Body>
      <Button label="Retry loading" onPress={fonts.retry} testID="startup-font-retry" />
    </View>
  );
  if (!fonts.ready) return <BrandedLoading label="Loading MotoTrack" />;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache} proxyUrl={proxyUrl}>
          <QueryClientProvider client={queryClient}>
            <SettingsProvider>
              <AuthBridge>
               <LocalizationProvider>
               <RecordingProvider>
               <OutboxProvider>
               <RevokedAccountGuard>
               <RideRemindersProvider>
              <UsageProvider>
              <SubscriptionProvider>
              <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.asphalt, direction: locale.direction }}>
                <KeyboardProvider>
                  <StatusBar style="light" />
                  <ThemeProvider value={navTheme}>
                    <PresentationProvider>
                    <AppTourProvider startupReady={startupReady}>
                    <RootLayoutNav />
                    <InterstitialHost />
                    </AppTourProvider>
                    </PresentationProvider>
                  </ThemeProvider>
                </KeyboardProvider>
              </GestureHandlerRootView>
              </SubscriptionProvider>
              </UsageProvider>
               </RideRemindersProvider>
               </RevokedAccountGuard>
               </OutboxProvider>
               </RecordingProvider>
               </LocalizationProvider>
              </AuthBridge>
            </SettingsProvider>
          </QueryClientProvider>
        </ClerkProvider>
      </ErrorBoundary>
      <StartupOverlay onFinished={finishStartup} />
    </SafeAreaProvider>
  );
}
