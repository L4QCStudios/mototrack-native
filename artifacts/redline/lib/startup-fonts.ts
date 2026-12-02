import Feather from '@expo/vector-icons/Feather';
import * as Font from 'expo-font';
import { useEffect, useState } from 'react';
import { useDesignSystemFonts } from '@workspace/mototrack-ui/hooks/use-fonts';

/** Catch lazy icon-font failures before any icon mounts; retry without changing auth or recording. */
export function useStartupFonts() {
  const { fontsLoaded, fontError } = useDesignSystemFonts();
  const [iconsLoaded, setIconsLoaded] = useState(() => Font.isLoaded('feather'));
  const [iconError, setIconError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setIconError(false);
    Font.loadAsync(Feather.font).then(
      () => { if (live) setIconsLoaded(true); },
      () => { if (live) setIconError(true); },
    );
    return () => { live = false; };
  }, [attempt]);
  return {
    ready: (fontsLoaded || !!fontError) && iconsLoaded,
    error: iconError,
    retry: () => { setIconError(false); setAttempt(n => n + 1); },
  };
}
