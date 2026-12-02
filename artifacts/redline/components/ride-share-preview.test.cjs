const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const fromApp = createRequire(path.resolve(__dirname, '../package.json'));
const ts = fromApp('typescript'), babel = fromApp('@babel/core');
const localePlugin = require('../scripts/i18n-plugin.cjs');
const { importExportPlugin: metro } = require(require.resolve('metro-transform-plugins', { paths: [fromApp.resolve('expo/metro-config')] }));
const filename = path.join(__dirname, 'RideSharePreview.tsx');
const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const jsx = (type, props) => ({ type, props: props ?? {} });
const walk = node => Array.isArray(node) ? node.flatMap(walk) : !node || typeof node !== 'object' ? []
  : [node, ...walk(node.props?.children)];
const runtime = {
  useLocaleSnapshot: () => ({ language: 'en', locale: 'en-US', units: 'imperial' }),
  tr: value => value,
  convertDisplayMeasurement: value => value,
  displayMeasurementUnit: value => value,
};
function component(name, globals) {
  const declaration = source.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === name);
  assert.ok(declaration);
  let text = declaration.getText(source);
  if (!text.startsWith('export ')) text = 'export ' + text;
  const compiled = babel.transformSync(text, {
    filename, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [localePlugin, [metro, { importDefault: '_importDefault', importAll: '_importAll' }]],
  }).code;
  const exports = {};
  vm.runInNewContext(ts.transpileModule(compiled, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, AbortController, ...globals, require(name) {
    if (name === '@/lib/localization/runtime') return runtime;
    assert.equal(name, 'react/jsx-runtime'); return { jsx, jsxs: jsx, Fragment: 'Fragment' };
  } });
  return exports[name];
}
const elements = Object.fromEntries(['View', 'Text', 'Body', 'Caps', 'Button', 'Chip', 'Panel', 'Skeleton', 'Sheet',
  'Message', 'SharedCard', 'RideCardFrame', 'RideRoute', 'RideStats', 'RideTitle', 'Avatar', 'MediaImage', 'RideMap',
  'EventChip', 'GroupChip'].map(s => [s, s]));
const tokens = { s: { row: {}, label: {}, hint: {} }, C: {}, radii: {}, M: { mapHeight: 200, rideRoute: 120 }, space: {} };
const card = {
  id: 'ride', title: 'Shared title', rider_name: 'Rider', rider_avatar: null, ride_date: '2026-11-20',
  road_name: null, ride_type: 'Cruise', distance_mi: 1.2, duration_min: 6, max_speed_mph: 33,
  event_ride: false, group_ride: false, photo_url: '/api/redline/media/allowed-photo',
  simplified_route: [{ lat: 40.125, lng: -111.125 }, { lat: 40.13, lng: -111.125, breakBefore: true }],
  trace: [{ x: .1, y: .1 }, { x: .9, y: .9, breakBefore: true }],
};
const reply = (audience = 'public', status = 'available') => ({
  audience, saved_audience: 'crew', status, hidden_photo_count: 1, ride: status === 'available' ? card : null,
});
const flush = () => new Promise(resolve => setImmediate(resolve));
function harness() {
  const hooks = [], effects = [], calls = [], navigations = [];
  let index = 0, userId = 'owner', props = { rideId: 'ride', ownerId: 'owner', initialAudience: 'crew' };
  const Preview = component('RideSharePreview', {
    ...elements, ...tokens, useAuth: () => ({ userId }), router: { push: value => navigations.push(value) },
    VISIBILITY: ['public', 'crew', 'private'].map(key => ({ key, label: key })),
    errMsg: (_error, fallback) => fallback,
    useRef(value) { const i = index++; if (!(i in hooks)) hooks[i] = { current: value }; return hooks[i]; },
    useState(value) { const i = index++; if (!(i in hooks)) hooks[i] = value; return [hooks[i], next => { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next; }]; },
    useEffect(effect, deps) {
      const i = index++, old = hooks[i];
      if (!old || deps.some((dep, n) => !Object.is(dep, old.deps[n]))) effects.push(() => {
        old?.cleanup?.(); hooks[i] = { deps, cleanup: effect() };
      });
    },
    createRideSharePreview(id, body, options) {
      return new Promise((resolve, reject) => calls.push({ id, body, options, resolve, reject }));
    },
  });
  const render = () => { index = 0; const tree = Preview(props); while (effects.length) effects.shift()(); return tree; };
  const nodes = () => walk(render());
  const byId = id => nodes().find(n => n.props.testID === id);
  return {
    render, nodes, byId, calls, navigations,
    user(value) { userId = value; render(); },
    ride(value) { props = { ...props, rideId: value }; render(); },
    unmount() { for (const hook of hooks) hook?.cleanup?.(); },
  };
}

test('preview starts only on demand, sends an audience and account guard, never writes visibility', async () => {
  const h = harness(); h.render(); assert.equal(h.calls.length, 0);
  h.byId('open-share-preview').props.onPress();
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].id, 'ride');
  assert.equal(JSON.stringify(h.calls[0].body), '{"audience":"crew"}');
  assert.equal(h.calls[0].options.headers['X-Share-Preview-Account'], 'owner');
  assert.ok(h.calls[0].options.signal);
  h.calls[0].resolve(reply('crew')); await flush();
  const output = h.nodes().find(n => n.type === 'SharedCard');
  assert.deepEqual(output.props.card, card);
  assert.ok(h.nodes().some(n => typeof n.props.children === 'string' && n.props.children.includes('including embedded metadata')));
  assert.equal(h.nodes().some(n => n.props.label === 'Save' || n.props.label === 'Publish'), false);
});
test('changing audiences clears old output and ignores out-of-order responses', async () => {
  const h = harness(); h.byId('open-share-preview').props.onPress();
  h.byId('preview-audience-public').props.onPress();
  assert.equal(h.calls[0].options.signal.aborted, true);
  h.calls[0].resolve(reply('crew')); await flush();
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
  h.calls[1].resolve(reply('public')); await flush();
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), true);
  h.byId('preview-audience-private').props.onPress();
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
  h.calls[2].resolve(reply('private', 'private')); await flush();
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
  assert.ok(h.nodes().some(n => n.props.text?.includes('Private means only you')));
});
test('close, account switches, ride switches and unmounts discard pending results', async () => {
  for (const action of ['close', 'account', 'ride', 'unmount']) {
    const h = harness(); h.byId('open-share-preview').props.onPress();
    if (action === 'close') h.nodes().find(n => n.type === 'Sheet').props.onClose();
    if (action === 'account') h.user('other');
    if (action === 'ride') h.ride('another-ride');
    if (action === 'unmount') h.unmount();
    assert.equal(h.calls[0].options.signal.aborted, true);
    h.calls[0].resolve(reply()); await flush();
    if (action === 'unmount') continue;
    assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
    if (action === 'account') {
      assert.equal(h.render(), null); h.user('owner');
      assert.equal(h.nodes().find(n => n.type === 'Sheet').props.open, false);
    }
  }
});
test('failures clear the card and require explicit retry; age and review states never display it', async () => {
  const h = harness(); h.byId('open-share-preview').props.onPress();
  h.calls[0].reject(new Error('connection lost')); await flush();
  assert.equal(h.calls.length, 1);
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
  h.byId('retry-share-preview').props.onPress(); assert.equal(h.calls.length, 2);
  h.calls[1].resolve(reply('public', 'age_restricted')); await flush();
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
  h.nodes().find(n => n.props.label === 'Review privacy settings').props.onPress();
  assert.deepEqual(h.navigations, ['/privacy']);
  h.byId('open-share-preview').props.onPress();
  h.calls[2].resolve(reply('crew', 'content_review')); await flush();
  assert.equal(h.nodes().some(n => n.type === 'SharedCard'), false);
});
test('the actual compiled shared card uses only projected geometry and eligible image sources', () => {
  const Card = component('SharedCard', {
    ...elements, ...tokens, shortDate: String, fmtNum: String, formatRideTime: String, formatSpeed: String,
  });
  const nodes = walk(Card({ card }));
  assert.deepEqual(nodes.find(n => n.type === 'RideMap').props.points, card.simplified_route);
  assert.equal(nodes.find(n => n.type === 'MediaImage').props.uri, card.photo_url);
  assert.equal(nodes.find(n => n.type === 'Avatar').props.url, undefined);
  assert.equal(nodes.some(n => n.props.onPress || n.props.href), false);
  const hidden = walk(Card({ card: { ...card, photo_url: null, simplified_route: [] } }));
  assert.equal(hidden.some(n => n.type === 'MediaImage' || n.type === 'RideMap'), false);
  assert.deepEqual(hidden.find(n => n.type === 'RideRoute').props.points, card.trace);
});
