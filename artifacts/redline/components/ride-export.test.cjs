const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function harness(os = 'ios') {
  const h = { uid: 'owner-a', requests: [], saved: 0, closed: false, settings: 0 };
  const cells = [], effects = []; let index = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const React = {
    useState(value) { const i = index++; if (!cells[i]) cells[i] = { value: typeof value === 'function' ? value() : value };
      return [cells[i].value, next => { cells[i].value = typeof next === 'function' ? next(cells[i].value) : next; }]; },
    useRef(value) { const i = index++; return cells[i] ??= { current: value }; },
    useCallback(fn, deps) { const i = index++; if (!cells[i] || !same(cells[i].deps, deps)) cells[i] = { fn, deps }; return cells[i].fn; },
    useEffect(fn, deps) { const i = index++; if (!cells[i] || !same(cells[i].deps, deps)) effects.push(() => {
      cells[i]?.cleanup?.(); cells[i] = { deps, cleanup: fn() }; }); },
  };
  class PhotoError extends Error { constructor() { super('Denied'); this.canAskAgain = false; } }
  const png = { png_base64: 'test-png', width: 1600, height: 400, route_included: false };
  const ports = {
    react: React, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { Platform: { OS: os }, Image: 'Image', View: 'View', Text: 'Text', Linking: { openSettings: async () => { h.settings++; } } },
    '@workspace/api-client-react': { useCreateRideOverlay: config => { h.config = config; return {
      mutateAsync: async args => { h.requests.push(JSON.parse(JSON.stringify(args))); return h.pending ? h.pending : png; }, reset() {},
    }; } },
  };
  const source = fs.readFileSync(path.join(__dirname, 'RideExportSheet.tsx'), 'utf8');
  const exports = {}, code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: id => {
    if (ports[id]) return ports[id];
    if (id.endsWith('/delivery')) return { ExportPhotoPermissionError: PhotoError, deliverRideOverlay: async (target, generate, guard) => {
      if (h.denied) throw new PhotoError(); await generate(); guard(); h.saved++; return os === 'web' ? 'download-started' : target === 'photos' ? 'saved' : 'share-sheet-closed';
    } };
    if (id === '@/lib/data') return { useRedline: () => ({ uid: h.uid }), errMsg: e => e.message };
    if (id === '@/components/Sheet') return { Sheet: 'Sheet' };
    if (id.includes('error')) return { errMsg: e => e.message };
    if (id.endsWith('/theme')) return { C: {}, M: { border: 1 }, radii: {}, s: {}, space: {} };
    if (id.endsWith('/haptics')) return { tick() {}, success() {}, warn() {} };
    if (id.includes('@workspace/mototrack-ui')) return new Proxy({}, { get: (_, k) => k });
    throw Error('Missing port ' + id);
  } });
  function nodes(node) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(nodes);
    return [node, ...nodes(node.props?.children)];
  }
  h.render = () => {
    index = 0; const tree = exports.RideExportSheet({ open: !h.closed, onClose: () => { h.closed = true; }, rideId: 'ride-a' });
    while (effects.length) effects.shift()();
    return nodes(tree);
  };
  h.find = id => h.render().find(n => n.props?.testID === id)?.props;
  h.press = async id => { const props = h.find(id); assert.ok(props, id); await props.onPress(); };
  return h;
}
test('overlay sheet makes no automatic request and requires the external-copy acknowledgement', async () => {
  const h = harness(); h.render(); assert.equal(h.requests.length, 0);
  assert.equal(h.find('export-save-photos').disabled, true);
  await h.press('export-save-photos'); assert.equal(h.requests.length, 0);
  await h.press('export-ack'); await h.press('export-preview');
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].data.include_route, false);
  assert.equal(h.requests[0].data.include_title, false);
  assert.deepEqual(h.requests[0].data.stats, ['distance', 'time', 'average']);
  assert.equal(h.config.request.headers['X-Overlay-Account'], 'owner-a');
  await h.press('export-save-photos'); assert.equal(h.requests.length, 2); assert.equal(h.saved, 1);
  assert.ok(h.find('export-saved'));
});
test('changing layout/units is sent to a fresh export, and the last selected statistic cannot be removed', async () => {
  const h = harness(); await h.press('export-ack'); await h.press('export-layout-stamp'); await h.press('export-units-km');
  await h.press('export-stat-average'); await h.press('export-stat-time'); await h.press('export-stat-distance');
  await h.press('export-save-photos');
  assert.equal(h.requests[0].data.layout, 'stamp'); assert.equal(h.requests[0].data.units, 'km');
  assert.deepEqual(h.requests[0].data.stats, ['distance']);
});
test('withdrawing acknowledgement while rendering prevents device delivery', async () => {
  const h = harness(); let resolve; h.pending = new Promise(r => { resolve = r; });
  await h.press('export-ack'); const operation = h.press('export-save-photos');
  await h.press('export-ack'); resolve({ png_base64: 'old', width: 1600, height: 400 }); await operation;
  assert.equal(h.saved, 0); assert.ok(!h.find('export-saved'));
});
test('closing or changing accounts during a render prevents stale delivery', async () => {
  for (const stop of ['close', 'account']) {
    const h = harness(); let resolve; h.pending = new Promise(r => { resolve = r; });
    await h.press('export-ack'); const operation = h.press('export-save-photos');
    if (stop === 'close') await h.press('export-close'); else { h.uid = 'owner-b'; h.render(); }
    resolve({ png_base64: 'old', width: 1600, height: 400 }); await operation; assert.equal(h.saved, 0);
  }
});
test('permanent Photos denial offers Settings and an alternative Share action', async () => {
  const h = harness(); h.denied = true; await h.press('export-ack'); await h.press('export-save-photos');
  const denial = h.find('export-denied'); assert.equal(denial.actionLabel, 'Open settings'); await denial.onAction();
  assert.equal(h.settings, 1); assert.ok(h.find('export-share-png')); assert.equal(h.saved, 0);
});
test('web shows Download PNG rather than a misleading Photos save button', async () => {
  const h = harness('web'); assert.ok(!h.find('export-save-photos')); await h.press('export-ack');
  await h.press('export-download-png'); assert.equal(h.requests.length, 1); assert.ok(h.find('export-download'));
});
