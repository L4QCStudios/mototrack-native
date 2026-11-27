import { useAuth, useSession } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { getGetAppTourQueryKey, useGetAppTour, useUpdateAppTour } from '@workspace/api-client-react';
import { router, usePathname, useRootNavigationState } from 'expo-router';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { AppTourResume, AppTourView } from '@/components/AppTourView';
import { errMsg, useRedline } from './data';
import { automaticTour, tourReady } from './app-tour-model';
import { usePresentation } from './presentation';
import { useRecording } from './recording/provider';
import { TOUR_STEPS } from './tour-content';
import { useUsage } from './usage';
import { space } from '@workspace/mototrack-ui/components/native/theme';

type TourContext = { replay: () => void; notice: string | null; blockConsent: boolean };
const Context = createContext<TourContext>({ replay() {}, notice: null, blockConsent: false });
export const useAppTour = () => useContext(Context);

/** Key the transient interaction state by account; the durable choice lives on the server. */
export function AppTourProvider({ children, startupReady }: { children: React.ReactNode; startupReady: boolean }) {
  const { userId } = useAuth();
  return <AccountTour key={userId ?? 'guest'} owner={userId ?? null} startupReady={startupReady}>{children}</AccountTour>;
}
function AccountTour({ children, owner, startupReady }: { children: React.ReactNode; owner: string | null; startupReady: boolean }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { session } = useSession();
  const st = useRedline();
  const rec = useRecording();
  const usage = useUsage();
  const presentation = usePresentation();
  const nav = useRootNavigationState();
  const pathname = usePathname();
  const qc = useQueryClient();
  const queryKey = [...getGetAppTourQueryKey(), owner ?? 'guest'];
  const query = useGetAppTour({ query: { queryKey, enabled: isLoaded && !!owner, staleTime: 0, refetchOnWindowFocus: true } });
  const update = useUpdateAppTour();
  const state = query.data?.owner_id === owner ? query.data : undefined;
  const [mode, setMode] = useState<'closed' | 'open' | 'exploring'>('closed');
  const [step, setStep] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [requested, setRequested] = useState(false);
  const [introduced, setIntroduced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const latch = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { const sub = AppState.addEventListener('change', value => setActive(value === 'active')); return () => sub.remove(); }, []);
  const ready = tourReady({
    authenticated: !!(isLoaded && isSignedIn && owner && session && !session.currentTask),
    startup: startupReady, navigation: !!nav?.key,
    accountData: !st.isLoading && !st.isError && st.uid === owner && !!st.me,
    // RecordingProvider's ready flag already includes the authenticated owner check.
    recordingReady: rec.ready, hasDraft: !!rec.draft,
    recordingBusy: rec.busy, overlay: !!presentation?.blockers || usage.interstitialOpen,
    foreground: active, pathname,
  });
  const automatic = !query.isError && automaticTour(state, owner, dismissed);
  // Let newly mounted forms register their blockers before opening any modal.
  useEffect(() => {
    // A foreground refresh may discover completion from another device.
    if (!ready || mode !== 'closed' || (!requested && (!automatic || query.isFetching))) return;
    const timer = setTimeout(() => {
      setStep(0); setError(null); setIntroduced(true); setRequested(false); setMode('open');
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, mode, requested, automatic, query.isFetching]);
  const closeForNow = () => {
    if (latch.current) return;
    setDismissed(true); setRequested(false); setMode('closed'); setError(null);
  };
  const remember = async (status: 'completed' | 'skipped') => {
    if (latch.current || !owner) return;
    latch.current = true; setBusy(true); setError(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Bound the confirmation wait, not the durable result: a lost response
      // can still mean the write succeeded. Repeating this update is idempotent.
      const result = await Promise.race([
        update.mutateAsync({ data: { owner_id: owner, status } }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Confirmation timed out')), 15000); }),
      ]);
      if (!alive.current || result.owner_id !== owner) return;
      qc.setQueryData(queryKey, result);
      setDismissed(true); setRequested(false); setMode('closed');
    } catch (e) {
      if (alive.current) setError(errMsg(e, 'Check your connection and retry.'));
    } finally {
      clearTimeout(timer);
      latch.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const notice = requested && !ready
    ? 'The tour will wait. Save any edits, finish and save or discard your recording, and close other sheets first.'
    : null;
  // Do not present the separate consent sheet immediately after this modal.
  // Its Profile CTA and explicit Privacy screen stay available throughout.
  const blockConsent = !startupReady || (!!owner && !query.isError && query.isLoading) || requested || automatic || introduced || mode !== 'closed';
  return (
    <Context.Provider value={{ replay: () => { setRequested(true); setDismissed(false); }, notice, blockConsent }}>
      {children}
      {mode === 'exploring' && ready ? <View style={{ padding: space['3'] }}><AppTourResume
        onResume={() => { if (!latch.current) setMode('open'); }} onDismiss={closeForNow} /></View> : null}
      <AppTourView visible={mode === 'open' && ready} step={step} busy={busy} error={error}
        onBack={() => { if (!latch.current) setStep(n => Math.max(0, n - 1)); }}
        onNext={() => { if (!latch.current) setStep(n => Math.min(TOUR_STEPS.length - 1, n + 1)); }}
        onSkip={() => { void remember('skipped'); }} onFinish={() => { void remember('completed'); }}
        onCloseForNow={closeForNow}
        onExplore={() => {
          if (latch.current || !ready) return;
          try { router.navigate(TOUR_STEPS[step].route); setMode('exploring'); }
          catch { setError('Could not open that section yet. Continue the tour or try again.'); }
        }} />
    </Context.Provider>
  );
}
