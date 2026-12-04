import assert from "node:assert/strict";
import test from "node:test";
import { assertPurchaseOwner, purchaseWasCancelled, serializePurchase } from "./session";

test("purchase operations serialize account changes and recover after failure", async () => {
  const events: string[] = [];
  const first = serializePurchase(async () => { events.push("old purchase"); await new Promise(r => setTimeout(r, 15)); events.push("old completed"); });
  const second = serializePurchase(async () => { events.push("new login"); throw new Error("cancelled"); });
  const third = serializePurchase(async () => { events.push("new purchase"); return true; });
  const result = await Promise.allSettled([first, second, third]);
  assert.deepEqual(events, ["old purchase", "old completed", "new login", "new purchase"]);
  assert.equal(result[1].status, "rejected");
  assert.equal(result[2].status, "fulfilled");
});
test("a completed old-account purchase cannot update the new account", () => {
  assert.doesNotThrow(() => assertPurchaseOwner("one", "one"));
  assert.throws(() => assertPurchaseOwner("one", "two"), /Account changed/);
  assert.throws(() => assertPurchaseOwner("one", null), /Account changed/);
});
test("purchase cancellation is distinct from payment errors", () => {
  assert.equal(purchaseWasCancelled({ userCancelled: true }), true);
  assert.equal(purchaseWasCancelled({ code: "1" }), true);
  assert.equal(purchaseWasCancelled({ code: "2" }), false);
  assert.equal(purchaseWasCancelled(null), false);
});
