import assert from "node:assert/strict";
import test from "node:test";
import { usableGarageBikes } from "./garage-access";

test("expiry keeps exactly the primary bike regardless of cached order", () => {
  const bikes = [
    { id: "oldest", created_date: "2026-01-01", is_primary: false },
    { id: "primary", created_date: "2026-09-01", is_primary: true },
    { id: "extra", created_date: "2026-02-01", is_primary: false },
  ];
  assert.deepEqual(usableGarageBikes(bikes, false).map(b => b.id), ["primary"]);
  assert.deepEqual(usableGarageBikes([...bikes].reverse(), false).map(b => b.id), ["primary"]);
  assert.equal(usableGarageBikes(bikes, true).length, 3);
  const remaining = bikes.filter(b => b.id !== "primary");
  assert.deepEqual(usableGarageBikes(remaining, false).map(b => b.id), ["oldest"]);
});
test("authoritative locks cannot be bypassed by stale client Pro state", () => {
  const bikes = [{ id: "free", is_primary: true }, { id: "extra", locked: true }];
  assert.deepEqual(usableGarageBikes(bikes, true).map(b => b.id), ["free"]);
  assert.deepEqual(usableGarageBikes([{ id: "gone-primary", is_primary: true, locked: true }, { id: "extra" }], false), []);
  assert.deepEqual(usableGarageBikes([], false), []);
  assert.deepEqual(usableGarageBikes([
    { id: "a", created_date: "2026-01-01T00:00:00.000Z", locked: true },
    { id: "b", created_date: "2026-01-01T00:00:00.000Z", locked: false },
  ], false).map(b => b.id), ["b"]);
});
test("a missing or duplicate primary uses a stable oldest-bike fallback", () => {
  const bikes = [{ id: "b", created_date: "2026-01-01" }, { id: "a", created_date: "2026-01-01" }];
  assert.deepEqual(usableGarageBikes(bikes, false).map(b => b.id), ["a"]);
  assert.deepEqual(usableGarageBikes(bikes.map(b => ({ ...b, is_primary: true })), false).map(b => b.id), ["a"]);
});
