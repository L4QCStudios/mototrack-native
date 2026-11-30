const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const babel = require('@babel/core');
const i18nPlugin = require('../scripts/i18n-plugin.cjs');
function harness(os = 'ios') {
  const h = { uid: 'owner-a', rideId: 'ride-a', requests: [], saved: 0, closed: false, settings: 0, copied: [], compositions: [] };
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
  const cancelComposition = () => {};
  h.image = png;
  const ports = {
    react: React, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { Platform: { OS: os }, Image: 'Image', View: 'View', Text: 'Text', Linking: { openSettings: async () => { h.settings++; } } },
    '@workspace/api-client-react': { useCreateRideOverlay: config => { h.config = config; return {
      mutateAsync: async args => { h.requests.push(JSON.parse(JSON.stringify(args))); return h.pending ? h.pending : h.image; }, reset() {},
    }; } },
  };
  const filename = path.join(__dirname, 'RideExportSheet.tsx');
  const source = babel.transformSync(fs.readFileSync(filename, 'utf8'), {
    filename, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] }, plugins: [i18nPlugin],
  }).code;
  const exports = {}, code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: id => {
    if (id.endsWith('/composition')) return { DEFAULT_PLACEMENT: { x: 0.5, y: 0.95, scale: 0.9 } };
    if (id.endsWith('/photo')) return { pickExportPhoto: async () => { if (h.photoError) throw Error('Unsupported image'); return h.pendingPhoto ?? h.selectedPhoto ?? null; } };
    if (id.endsWith('/use-composer')) return { usePhotoComposer: () => ({ composer: null, cancelComposition, composePhoto: async (photo, image, placement) => {
      h.compositions.push({ photo, image, placement }); if (h.composeError) throw Error('Composition failed');
      return h.pendingComposition ?? { ...image, width: photo.width, height: photo.height, png_base64: 'composed-png' };
    } }) };
    if (id === 'expo-clipboard') return { setStringAsync: async text => { if (h.copyFail) throw Error('Clipboard unavailable'); h.copied.push(text); } };
    if (ports[id]) return ports[id];
    if (id === '@/lib/localization/runtime') return {
      useLocaleSnapshot: () => ({ language: 'en', locale: 'en-US', units: 'imperial' }),
      tr: message => { assert.equal(typeof message, 'string', 'React arrays/objects must never reach the text translator'); return message; },
    };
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
    index = 0; const tree = exports.RideExportSheet({ open: !h.closed, onClose: () => { h.closed = true; }, rideId: h.rideId });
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
  assert.equal(h.requests[0].data.layout, 'card');
  assert.equal(h.requests[0].data.include_title, false);
  assert.deepEqual(h.requests[0].data.stats, ['distance', 'time', 'average']);
  assert.equal(h.config.request.headers['X-Overlay-Account'], 'owner-a');
  await h.press('export-save-photos'); assert.equal(h.requests.length, 2); assert.equal(h.saved, 1);
  assert.ok(h.find('export-saved'));
});
test('share card explains missing app download links without exposing dummy links', async () => {
  const h = harness();
  await h.press('export-ack'); await h.press('export-preview');
  assert.equal(h.find('export-layout-card').active, true);
  assert.ok(h.find('export-link-unavailable'));
  assert.equal(h.find('export-copy-app-link'), undefined);
  assert.equal(h.find('export-copy-caption'), undefined);
});
test('configured app link and sharing caption copy exactly without changing the ride audience', async () => {
  const h = harness();
  h.image = { ...h.image, app_download_url: 'https://example.com/mototrack', share_text: 'Ride with MotoTrack: https://example.com/mototrack' };
  await h.press('export-ack'); await h.press('export-preview');
  assert.equal(h.find('export-link-unavailable'), undefined);
  await h.press('export-copy-app-link'); await h.press('export-copy-caption');
  assert.deepEqual(h.copied, [h.image.app_download_url, h.image.share_text]);
  assert.ok(h.find('export-copied'));
  assert.equal(h.requests.length, 1, 'copying public promotional text does not post or mutate a ride');
  assert.equal(h.requests[0].data.include_route, false);
});
test('a clipboard failure retries the copy instead of claiming success or re-rendering the PNG', async () => {
  const h = harness();
  h.image = { ...h.image, app_download_url: 'https://example.com/mototrack', share_text: 'Ride with MotoTrack: https://example.com/mototrack' };
  await h.press('export-ack'); await h.press('export-preview');
  h.copyFail = true; await h.press('export-copy-caption');
  assert.ok(h.find('export-copy-error')); assert.equal(h.find('export-copied'), undefined);
  h.copyFail = false; await h.find('export-copy-error').onAction();
  assert.deepEqual(h.copied, [h.image.share_text]);
  assert.equal(h.requests.length, 1);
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
test('photo composition stays local, positions the overlay and preserves explicit privacy choices', async () => {
  const h = harness(); h.selectedPhoto = { uri: 'data:image/jpeg;base64,local-photo', width: 1200, height: 1600 };
  await h.press('export-choose-photo');
  assert.equal(h.requests.length, 0);
  assert.equal(h.find('export-layout-card').disabled, true);
  await h.press('export-layout-card'); await h.press('export-layout-stamp');
  await h.press('export-position-left'); await h.press('export-position-top'); await h.press('export-size-small');
  await h.press('export-ack'); await h.press('export-preview');
  assert.equal(h.requests[0].data.layout, 'stamp');
  assert.equal(h.requests[0].data.include_route, false); assert.equal(h.requests[0].data.include_title, false);
  assert.ok(!JSON.stringify(h.requests).includes('local-photo'), 'never upload photo bytes');
  assert.deepEqual(JSON.parse(JSON.stringify(h.compositions[0].placement)), { x: .05, y: .05, scale: .5 });
  assert.match(h.find('export-preview-image').source.uri, /composed-png/);
  await h.press('export-save-photos');
  assert.equal(h.compositions.length, 2); assert.equal(h.saved, 1);
  await h.press('export-remove-photo'); await h.press('export-share-png');
  assert.equal(h.compositions.length, 2, 'removing the photo returns to transparent PNG');
  assert.equal(h.requests.length, 3); assert.equal(h.requests[2].data.layout, 'stamp');
});
test('picker cancellation retains an existing composition and failed picking offers retry', async () => {
  const h = harness(); await h.press('export-choose-photo'); assert.equal(h.find('export-remove-photo'), undefined);
  h.selectedPhoto = { uri: 'local', width: 800, height: 600 }; await h.press('export-choose-photo');
  h.selectedPhoto = null; await h.press('export-choose-photo'); assert.ok(h.find('export-remove-photo'));
  h.photoError = true; await h.press('export-choose-photo'); assert.ok(h.find('export-photo-error'));
  assert.equal(h.requests.length, 0);
});
test('closing, changing rides or switching accounts discards a pending photo selection', async () => {
  for (const stop of ['close', 'ride', 'account']) {
    const h = harness(); let resolve; h.pendingPhoto = new Promise(r => { resolve = r; });
    const pending = h.press('export-choose-photo');
    if (stop === 'close') await h.press('export-close');
    else if (stop === 'ride') { h.rideId = 'ride-b'; h.render(); }
    else { h.uid = 'owner-b'; h.render(); }
    resolve({ uri: 'private-photo', width: 800, height: 600 }); await pending;
    assert.equal(h.find('export-remove-photo'), undefined); assert.equal(h.saved, 0);
  }
});
test('composition failure does not save and stale composition cannot be delivered', async () => {
  const h = harness(); h.selectedPhoto = { uri: 'local', width: 800, height: 600 };
  await h.press('export-choose-photo'); await h.press('export-ack');
  h.composeError = true; await h.press('export-save-photos'); assert.ok(h.find('export-error')); assert.equal(h.saved, 0);
  h.composeError = false; let resolve; h.pendingComposition = new Promise(r => { resolve = r; });
  const pending = h.press('export-save-photos');
  // Wait for the overlay request to reach the local compositor.
  await new Promise(r => setImmediate(r));
  await h.press('export-close'); resolve(h.image); await pending; assert.equal(h.saved, 0);
});
