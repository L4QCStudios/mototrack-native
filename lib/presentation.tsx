import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';

type Presentation = { blockers: number; register: (id: string, blocked: boolean) => void };
const Context = createContext<Presentation | null>(null);
/** Other sheets and unsaved forms take priority over an introductory tour. */
export function PresentationProvider({ children }: { children: React.ReactNode }) {
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const register = useCallback((id: string, blocked: boolean) => setIds(previous => {
    if (previous.has(id) === blocked) return previous;
    const next = new Set(previous);
    if (blocked) next.add(id); else next.delete(id);
    return next;
  }), []);
  const value = useMemo(() => ({ blockers: ids.size, register }), [ids, register]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const usePresentation = () => useContext(Context);
export function usePresentationBlocker(blocked: boolean) {
  const id = useId();
  const register = usePresentation()?.register;
  useEffect(() => {
    register?.(id, blocked);
    return () => register?.(id, false);
  }, [id, blocked, register]);
}
