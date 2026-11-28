const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
function harness(options = {}) {
  const calls = { permissions: [], current: 0, cached: 0, queries: [], gpsOptions: [] };
  let now = Date.now(), phase = 'active';
  class Clock extends Date { static now() { return now; } }
  const fix = () => ({ timestamp: now, coords: { latitude: 40.781234, longitude: -111.931234 } });
  const ports = {
    'react-native': { Platform: { OS: options.os ?? 'android' }, AppState: { get currentState() { return phase; } } },
    'expo-location': { Accuracy: { Balanced: 'balanced' },
      async requestForegroundPermissionsAsync() { calls.permissions.push('request'); return { granted: options.granted !== false, canAskAgain: false }; },
      async getForegroundPermissionsAsync() { calls.permissions.push('read'); return { granted: options.granted !== false, canAskAgain: false }; },
      async getLastKnownPositionAsync(input) { calls.cached++; assert.equal(input.maxAge, 120000); return options.noCache ? null : fix(); },
      async getCurrentPositionAsync(input) { calls.current++; calls.gpsOptions.push(input); return fix(); },
    },
    './recording/runtime': { getRecordingSnapshot: () => ({ owner: 'owner', draft: options.draft ?? null }) },
    '@workspace/api-client-react': { async getEventAreas(query) { calls.queries.push(JSON.parse(JSON.stringify(query))); return { items: [{ ...query, label: 'Approximate area', timezone: 'America/Denver' }] }; } },
  };
  const file = path.join(__dirname, 'event-location.ts');
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, Date: Clock, Error, Promise, Math, AbortSignal, setTimeout, clearTimeout, require(name) {
    assert.ok(name in ports, name); return ports[name];
  } });
  return { calls, area: exports.currentEventArea, background() { phase = 'background'; }, advance(ms) { now += ms; }, now: () => now };
}
test('discovery without permission never starts GPS or uploads a fallback location', async () => {
  const h = harness({ granted: false });
  await assert.rejects(h.area(false, 'owner'), /Allow location/);
  assert.deepEqual(h.calls.permissions, ['read']); assert.equal(h.calls.current, 0); assert.equal(h.calls.queries.length, 0);
});
test('cached foreground discovery rounds location and does not ask permission automatically', async () => {
  const h = harness(); await h.area(false, 'owner');
  assert.equal(h.calls.current, 0); assert.deepEqual(h.calls.permissions, ['read']);
  assert.deepEqual(h.calls.queries[0], { lat: 40.78, lng: -111.93 });
});
test('overlapping foreground requests share a single balanced GPS fix and reuse it for two minutes', async () => {
  const h = harness({ noCache: true });
  await Promise.all([h.area(true, 'owner'), h.area(false, 'owner')]);
  assert.equal(h.calls.current, 1); assert.equal(h.calls.gpsOptions[0].accuracy, 'balanced');
  await h.area(false, 'owner'); assert.equal(h.calls.current, 1);
  h.advance(120001); await h.area(false, 'owner'); assert.equal(h.calls.current, 2);
});
test('web uses its real foreground location API without unsupported last-known native calls', async () => {
  const h = harness({ os: 'web' }); await h.area(true, 'owner');
  assert.equal(h.calls.cached, 0); assert.equal(h.calls.current, 1);
});
test('an active ride supplies its existing GPS fix without another permission or GPS request', async () => {
  const h = harness({ draft: { status: 'recording', lastSample: { lat: -1.29123, lng: 36.82123, t: Date.now() } } });
  await h.area(false, 'owner');
  assert.equal(h.calls.permissions.length, 0); assert.equal(h.calls.current, 0);
  assert.deepEqual(h.calls.queries[0], { lat: -1.29, lng: 36.82 });
});
test('a stale paused ride asks for a city instead of reactivating GPS', async () => {
  const h = harness({ draft: { status: 'paused', lastSample: { lat: 40, lng: -111, t: Date.now() - 300000 } } });
  await assert.rejects(h.area(false, 'owner'), /recent ride GPS fix/);
  assert.equal(h.calls.current, 0); assert.equal(h.calls.queries.length, 0);
});
test('discovery never starts a GPS request while the app is in the background', async () => {
  const h = harness({ noCache: true }); h.background();
  await assert.rejects(h.area(false, 'owner'), /Open MotoTrack/);
  assert.equal(h.calls.current, 0); assert.equal(h.calls.permissions.length, 0);
});
test('device timezone is read afresh from the OS rather than pinned to the account or launch zone', () => {
  let zone = 'America/Denver';
  const exports = {};
  const file = path.join(__dirname, 'reminders/device-timezone.ts');
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) },
  });
  assert.equal(exports.deviceTimezone(), 'America/Denver'); zone = 'Africa/Nairobi';
  assert.equal(exports.deviceTimezone(), 'Africa/Nairobi'); zone = '';
  assert.equal(exports.deviceTimezone(), null);
});
