import { useAuth } from '@clerk/expo';
import {
  getGetBillingConfigurationQueryKey, syncBillingSubscription, useGetBillingConfiguration,
  type BillingConfiguration,
} from '@workspace/api-client-react';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type Purchases from 'react-native-purchases';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import { useUsage } from './usage';
import { assertPurchaseOwner, purchaseWasCancelled, serializePurchase } from './purchases/session';
import { errMsg } from './data';

type Catalog = { owner: string; annual: PurchasesPackage | null; pendingVerification: boolean };
type BillingContext = {
  annual: PurchasesPackage | null; testMode: boolean; loading: boolean; busy: boolean;
  error: string | null; notice: string | null; pendingVerification: boolean;
  purchase: () => Promise<void>; restore: () => Promise<void>; verify: () => Promise<void>; retry: () => void;
};
const Context = createContext<BillingContext | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { userId } = useAuth();
  const usage = useUsage();
  const owner = useRef(userId);
  owner.current = userId;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const configQuery = useGetBillingConfiguration({
    query: {
      queryKey: [...getGetBillingConfigurationQueryKey(), userId],
      enabled: !!userId && usage.recPhase !== 'live', staleTime: 300_000, retry: 1,
    },
    request: { headers: { 'X-Billing-Account': userId ?? '' } },
  });
  const config = configQuery.data?.user_id === userId ? configQuery.data : null;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const latch = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const alive = (id: string) => mounted.current && owner.current === id;
  const assertCurrent = (id: string) => {
    assertPurchaseOwner(id, mounted.current ? owner.current : null);
  };
  const withSdk = async <T,>(c: BillingConfiguration, operation: (sdk: typeof Purchases) => Promise<T>) =>
    serializePurchase(async () => {
      assertCurrent(c.user_id);
      if (c.mode !== 'test' || !c.sdk_key?.startsWith('test_')) throw new Error('Purchases are not available in this build.');
      // Lazy import keeps optional billing initialization failures out of app rendering.
      const sdk = (await import('react-native-purchases')).default;
      assertCurrent(c.user_id);
      if (!await sdk.isConfigured()) sdk.configure({ apiKey: c.sdk_key, appUserID: c.user_id });
      assertCurrent(c.user_id);
      if (await sdk.getAppUserID() !== c.user_id) await sdk.logIn(c.user_id);
      assertCurrent(c.user_id);
      const result = await operation(sdk);
      assertCurrent(c.user_id);
      return result;
    });
  const applyInfo = (c: BillingConfiguration, info: CustomerInfo) => {
    if (!alive(c.user_id)) return;
    setCatalog(previous => ({
      owner: c.user_id, annual: previous?.owner === c.user_id ? previous.annual : null,
      pendingVerification: !!info.entitlements.active[c.entitlement_identifier],
    }));
  };
  useEffect(() => {
    if (usage.recPhase === 'live') return;
    setError(null); setNotice(null); setCatalog(null);
    setLoading(false);
    if (!config || config.mode !== 'test') return;
    let disposed = false;
    setLoading(true);
    void withSdk(config, async sdk => ({
      offerings: await sdk.getOfferings(), info: await sdk.getCustomerInfo(),
    })).then(({ offerings, info }) => {
      if (disposed || !alive(config.user_id)) return;
      const annual = offerings.current?.annual ?? null;
      if (!annual || annual.product.subscriptionPeriod !== 'P1Y') throw new Error('The annual Pro subscription is unavailable. Please retry.');
      setCatalog({ owner: config.user_id, annual, pendingVerification: !!info.entitlements.active[config.entitlement_identifier] });
    }).catch(e => { if (!disposed && alive(config.user_id)) setError(errMsg(e, 'Could not load purchases.')); })
      .finally(() => { if (!disposed && alive(config.user_id)) setLoading(false); });
    return () => { disposed = true; };
  }, [config, refresh, usage.recPhase]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && userId && usage.recPhase !== 'live') { void configQuery.refetch(); setRefresh(n => n + 1); }
    });
    return () => sub.remove();
  }, [configQuery.refetch, userId, usage.recPhase]);
  const run = async (action: 'purchase' | 'restore' | 'verify') => {
    if (latch.current || !userId || !config || usage.recPhase === 'live') return;
    const id = userId;
    latch.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      if (action !== 'verify') {
        const info = await withSdk(config, async sdk => {
          if (action === 'restore') return sdk.restorePurchases();
          const annual = catalog?.owner === id ? catalog.annual : null;
          if (!annual) throw new Error('The annual Pro subscription is unavailable. Please retry.');
          return (await sdk.purchasePackage(annual)).customerInfo;
        });
        applyInfo(config, info);
      }
      // Never grant Pro based on the device's CustomerInfo or a successful chooser.
      for (let attempt = 0; attempt < 4; attempt++) {
        assertCurrent(id);
        const verified = await syncBillingSubscription({ headers: { 'X-Billing-Account': id } });
        assertCurrent(id);
        if (verified.user_id !== id) throw new Error('Account changed. Reopen the upgrade screen.');
        usage.setUsage(verified);
        if (verified.is_pro) {
          setNotice('Pro access verified. All bikes, unlimited rides and no ads are unlocked.');
          setCatalog(previous => previous?.owner === id ? { ...previous, pendingVerification: false } : previous);
          return;
        }
        if (action === 'restore') break;
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
      setNotice(action === 'restore' ? 'No active Pro subscription was found for this account.' :
        'Purchase received. Verification is still pending. Tap Verify Pro access; do not purchase again.');
    } catch (e) {
      if (alive(id) && !purchaseWasCancelled(e)) setError(errMsg(e, 'Could not complete your purchase. Please retry.'));
    } finally {
      latch.current = false;
      if (alive(id)) setBusy(false);
    }
  };
  const retry = useCallback(() => { void configQuery.refetch(); setRefresh(n => n + 1); }, [configQuery.refetch]);
  return <Context.Provider value={{
    annual: catalog && catalog.owner === userId ? catalog.annual : null,
    pendingVerification: !!catalog && catalog.owner === userId && catalog.pendingVerification,
    testMode: config?.mode === 'test',
    loading: !!userId && (configQuery.isLoading || loading), busy,
    error: error ?? (configQuery.error ? errMsg(configQuery.error, 'Could not load purchases.') : null), notice,
    purchase: () => run('purchase'), restore: () => run('restore'), verify: () => run('verify'), retry,
  }}>{children}</Context.Provider>;
}
export function useSubscription() {
  const context = useContext(Context);
  if (!context) throw new Error('useSubscription must be used within SubscriptionProvider');
  return context;
}
