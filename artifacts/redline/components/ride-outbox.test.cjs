const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const jsx = (type, props) => ({ type, props });
function pureModule(file, ports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, require(name) {
    if (name in ports) return ports[name];
    if (name === '@/components/community') return { CommunityScreeningNotice: 'CommunityScreeningNotice' };
    throw Error('Unexpected import: ' + name);
  } });
  return exports;
}
const metrics = pureModule('../lib/ride-metrics.ts');
const recordingModel = pureModule('../lib/recording/model.ts', {
  '../types': { DEFAULT_RIDE_TYPE: 'Cruise' }, '../ride-metrics': metrics,
});
function render(rows = [], options = {}) {
  const calls = { routes: [], retries: [] };
  const ui = new Proxy({}, { get: (_, name) => name });
  const ports = {
    react: {},
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Text: 'Text', View: 'View' },
    'expo-router': { router: { push: route => calls.routes.push(route) } },
    '@/lib/recording/outbox-provider': { useRideOutbox: () => ({
      rows, ready: true, online: true, error: null,
      retry: async key => { calls.retries.push(key); }, ...options,
    }) },
    '@workspace/mototrack-ui/components/native/theme': { s: {}, space: {} },
  };
  for (const family of ['button', 'card', 'chip', 'alert', 'typography'])
    ports['@workspace/mototrack-ui/components/native/' + family] = ui;
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, 'ride-outbox.tsx'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  ports['@/components/community'] = { CommunityScreeningNotice: 'CommunityScreeningNotice' };
  vm.runInNewContext(source, { exports, require(name) {
    if (name in ports) return ports[name];
    throw Error('Unexpected import: ' + name);
  } });
  const tree = exports.RideOutboxStatus();
  function nodes(node, predicate) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(child => nodes(child, predicate));
    return [...(predicate(node) ? [node] : []), ...nodes(node.props?.children, predicate)];
  }
  return { calls, text: JSON.stringify(tree), nodes: predicate => nodes(tree, predicate) };
}
const row = (state, extra = {}) => ({ owner: 'fixture-owner', key: 'original-key', title: 'Fixture ride',
  createdAt: 1700000000000, endedAt: 1700000000000, state, remoteId: null, error: null, discarded: false, ...extra });

test('pending, uploading and failed rides explicitly confirm the device copy, not account sync', async () => {
  for (const state of ['pending', 'uploading', 'failed']) {
    const h = render([row(state)]);
    assert.match(h.text, /Saved on this device/);
    assert.match(h.text, /Account sync is not confirmed yet/);
    assert.doesNotMatch(h.text, /Saved to your account/);
    assert.match(h.text, state === 'failed' ? /Sync needs attention/ : state === 'uploading' ? /Syncing to your account/ : /Waiting to sync/);
    const retry = h.nodes(n => n.props?.label === 'Retry sync')[0];
    if (state === 'uploading') assert.equal(retry, undefined);
    else { await retry.props.onPress(); assert.deepEqual(h.calls.retries, ['original-key']); }
  }
});
test('confirmed account saves open the ride itself, not an empty encounters page', async () => {
  const h = render([row('synced', { remoteId: 'confirmed-ride' })]);
  assert.match(h.text, /Saved to your account/);
  assert.doesNotMatch(h.text, /Saved on this device|Retry sync/);
  await h.nodes(n => n.props?.label === 'View saved ride')[0].props.onPress();
  assert.equal(h.calls.routes[0].pathname, '/rides/[rideId]');
  assert.equal(h.calls.routes[0].params.rideId, 'confirmed-ride');
});
test('discarded and expired rides never claim that a GPS copy was saved', () => {
  const discarded = render([row('synced', { discarded: true })]);
  assert.match(discarded.text, /Not saved — too short/);
  assert.doesNotMatch(discarded.text, /Saved to your account|Saved on this device|View saved ride/);
  const expired = render([row('expired')]);
  assert.match(expired.text, /Device GPS copy expired/);
  assert.doesNotMatch(expired.text, /Saved on this device|Retry sync/);
});
test('an older unsynced ride cannot be hidden behind newer synced summaries', () => {
  const h = render([row('pending'), ...Array.from({ length: 20 }, (_, i) => row('synced', {
    key: 'synced-' + i, title: 'Synced ' + i, remoteId: 'remote-' + i,
  }))]);
  assert.match(h.text, /Fixture ride/);
  assert.equal(h.nodes(n => n.props?.testID === 'queued-original-key').length, 1);
});
test('loading, storage errors and empty queues do not falsely claim rides were lost', () => {
  assert.match(render([], { ready: false }).text, /Checking rides saved on this device/);
  assert.doesNotMatch(render([], { ready: false }).text, /No saved rides/);
  assert.match(render([], { error: 'Could not read device storage' }).text, /Could not read device storage/);
  assert.doesNotMatch(render([], { error: 'Could not read device storage' }).text, /No saved rides/);
  assert.match(render([]).text, /Feed → My rides/);
  assert.equal(render([row('pending')], { online: false }).nodes(n => n.props?.label === 'Retry sync')[0].props.disabled, true);
});

function recording({ diskFailure = false, synced = false, speedAvailable = true } = {}) {
  const calls = [], routes = [], payloads = [];
  const details = () => ({ title: 'Fixture ride', type: 'Cruise', bikeSel: '', weather: '', cond: '',
    notes: '', photos: [], visibility: 'private', groupId: null, eventId: null });
  const rec = { status: 'finished', ready: true, busy: false, points: [], seconds: 123, distance: 1.234567, maxSpeed: 20.123456,
    draft: { startedAt: Date.now() - 123000, details: details(), maxSpeed: speedAvailable ? 20.123456 : 0, hasSpeedSamples: speedAvailable },
    prepareSave: async value => { calls.push('prepare'); payloads.push(value); return { ...value, idempotency_key: 'original-key' }; },
    reset: async () => { calls.push('reset'); rec.draft = null; rec.status = 'idle'; return true; },
  };
  const outbox = { ready: true, enqueue: async () => {
    calls.push('persist');
    if (diskFailure) throw Error('Device storage is full');
    return 'original-key';
  }, flush: async () => { calls.push('sync'); } };
  const ui = new Proxy({}, { get: (_, name) => name });
  const ports = {
    react: { useState: value => [typeof value === 'function' ? value() : value, () => {}],
      useRef: value => ({ current: value }), useEffect() {} },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', Text: 'Text', Linking: {} },
    '@expo/vector-icons': { Feather: 'Feather' },
    'expo-router': { useLocalSearchParams: () => ({}), router: { push: value => routes.push(value) } },
    '@/hooks/useRideRecorder': { useRideRecorder: () => rec },
    '@/lib/data': { useRedline: () => ({ uid: 'owner', myBikes: [], me: {} }),
      errMsg: error => error.message },
    '@/lib/usage': { useUsage: () => ({ isPro: false, maybeInterstitial: async () => {} }), rideLimitUsage: () => null },
    '@/lib/geo': { clock: () => '', fmtNum: String, normalizeTrace: () => [] },
    '@/lib/types': { RIDE_TYPES: [] },
    '@/lib/garage-access': { usableGarageBikes: () => [] },
    '@/lib/recording/model': { defaultDetails: details, recordedPeakMph: recordingModel.recordedPeakMph },
    '@/lib/ride-metrics': metrics,
    '@/lib/recording/runtime': { getRecordingSnapshot: () => ({ owner: 'owner' }) },
    '@/lib/recording/outbox-provider': { useRideOutbox: () => outbox },
    '@/lib/recording/outbox-store': { uploadStore: { get: async () => synced
      ? { state: 'synced', remoteId: 'confirmed-ride', discarded: false } : { state: 'pending' } } },
    '@/lib/presentation': { usePresentationBlocker() {} },
    '@workspace/mototrack-ui/components/native/theme': { C: {}, M: {}, T: {}, radii: {}, s: {}, space: {} },
    '@workspace/mototrack-ui/components/native/haptics': { success() {}, tick() {}, warn() {} },
  };
  for (const module of ['@/components/KeyboardAwareScrollViewCompat', '@/components/rides', '@/components/Sheet',
    '@/components/recording-extras', '@/components/ride-outbox', '@/components/ui'])
    ports[module] = ui;
  for (const family of ['alert', 'button', 'card', 'chip', 'input', 'telemetry-chart', 'typography'])
    ports['@workspace/mototrack-ui/components/native/' + family] = ui;
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../app/(tabs)/record.tsx'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  ports['@/components/community'] = { CommunityScreeningNotice: 'CommunityScreeningNotice' };
  vm.runInNewContext(source, { exports, require(name) {
    if (name in ports) return ports[name];
    throw Error('Unexpected import: ' + name);
  } });
  function find(node, predicate) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
    return predicate(node) ? node : find(node.props?.children, predicate);
  }
  const tree = exports.default();
  const scroll = find(tree, node => node.type === 'KeyboardAwareScrollViewCompat');
  assert.equal(scroll.props.children[0].type, 'RideOutboxStatus');
  return { calls, routes, rec, payloads, save: () => find(tree, node => node.props?.testID === 'save-ride').props.onPress() };
}
test('Save clears the recorder only after device persistence and opens details only after account confirmation', async () => {
  for (const synced of [false, true]) {
    const h = recording({ synced });
    await h.save();
    assert.deepEqual(h.calls, ['prepare', 'persist', 'reset', 'sync']);
    assert.equal(h.routes.length, synced ? 1 : 0);
    if (synced) assert.equal(h.routes[0].pathname, '/rides/[rideId]');
  }
});
test('failed device persistence keeps the finished draft and never navigates or attempts account sync', async () => {
  const h = recording({ diskFailure: true });
  await h.save();
  assert.deepEqual(h.calls, ['prepare', 'persist']);
  assert.equal(h.rec.status, 'finished');
  assert.ok(h.rec.draft);
  assert.equal(h.routes.length, 0);
});
test('the actual Save handler retains decimal speeds and omits an unavailable sensor peak', async () => {
  for (const speedAvailable of [true, false]) {
    const h = recording({ speedAvailable });
    await h.save();
    const payload = JSON.parse(JSON.stringify(h.payloads[0]));
    assert.equal(payload.avg_speed_mph, 1.234567 * 3600 / 123);
    assert.equal(payload.duration_min, 123 / 60);
    if (speedAvailable) assert.equal(payload.max_speed_mph, 20.123456);
    else assert.equal('max_speed_mph' in payload, false);
  }
});
