/** The native SDK is a singleton: account changes and purchases must be serialized. */
let tail: Promise<unknown> = Promise.resolve();
export function serializePurchase<T>(operation: () => Promise<T>): Promise<T> {
  const next = tail.then(operation, operation);
  tail = next.catch(() => undefined);
  return next;
}
export function assertPurchaseOwner(expected: string, current: string | null | undefined) {
  if (expected !== current) throw new Error("Account changed. Reopen the upgrade screen.");
}
export function purchaseWasCancelled(error: unknown) {
  return !!error && typeof error === "object" &&
    (("userCancelled" in error && error.userCancelled === true) ||
      ("code" in error && String(error.code) === "1"));
}
