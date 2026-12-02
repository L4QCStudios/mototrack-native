const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const fromApp = createRequire(path.resolve(__dirname, '../package.json'));
const babel = fromApp('@babel/core');
const localePlugin = require('../scripts/i18n-plugin.cjs');
const expoConfig = fromApp.resolve('expo/metro-config');
const { importExportPlugin } = require(require.resolve('metro-transform-plugins', { paths: [expoConfig] }));
const jsx = (type, props) => ({ type, props: props ?? {} });
const walk = node => Array.isArray(node) ? node.flatMap(walk)
  : node && typeof node === 'object' && node.type ? [node, ...walk(node.props.children)] : [];
function evaluate(text, globals) {
  const exports = {};
  const js = ts.transpileModule(text, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(js, { exports, require(name) {
    if (name === '@/lib/localization/runtime') return {
      useLocaleSnapshot: () => ({ language: 'en', locale: 'en-US', units: 'imperial' }), tr: text => text,
    };
    assert.equal(name, 'react/jsx-runtime'); return { jsx, jsxs: jsx, Fragment: 'Fragment' };
  }, ...globals });
  return exports;
}
function component(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = source.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === name);
  assert.ok(fn, 'Actual component must exist');
  // Privacy tests must exercise the production locale and Metro import visitors.
  const compiled = name === 'RideVisibilityEditor' ? babel.transformSync(fn.getText(source), {
    filename: path.resolve(__dirname, file), babelrc: false, configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [localePlugin, [importExportPlugin, { importDefault: '_importDefault', importAll: '_importAll' }]],
  }).code : fn.getText(source);
  const module = evaluate(compiled, globals);
  return module[name] ?? module.default;
}
const elements = Object.fromEntries([
  'View', 'Text', 'Pressable', 'RideCardFrame', 'Avatar', 'Chip', 'EventChip', 'GroupChip', 'RideSharePreview',
  'RideTitle', 'MediaImage', 'RideMap', 'RideRoute', 'RideStats', 'Feather', 'ScreenTop', 'EmptyState', 'Button',
].map(name => [name, name]));
const ride = { id: 'fixture-ride', title: 'Synthetic ride', created_by_id: 'owner', duration_min: 1.45 };
const tokens = { s: { row: {}, screen: {} }, C: {}, M: { mapHeight: 200 }, radii: {}, space: {}, content: {} };

test('ride navigation and cheering are siblings, not nested interactive controls', () => {
  const navigations = [], cheers = [];
  const Card = component('rides.tsx', 'RideCard', {
    ...elements, ...tokens, useRedline: () => ({
      uid: 'owner', kudosByRide: new Map(), commentsByRide: new Map(), riderByUser: new Map(),
    }), useCheer: () => ({ toggle: r => cheers.push(r.id) }),
    useFocusRing: () => ({ focusProps: {}, ring: {} }),
    router: { push: r => navigations.push(r) }, tap() {}, isDemo: () => false,
    shortDate: () => '', ridePoints: () => [], fmtNum: String, formatRideTime: String, formatSpeed: String,
  });
  const nodes = walk(Card({ ride }));
  const frame = nodes.find(n => n.type === 'RideCardFrame');
  assert.equal(frame.props.onPress, undefined);
  const open = nodes.find(n => n.props.testID === 'open-ride-' + ride.id);
  const cheer = nodes.find(n => n.props.testID === 'cheer-' + ride.id);
  assert.equal(walk(open.props.children).includes(cheer), false);
  cheer.props.onPress(); assert.deepEqual(cheers, [ride.id]); assert.equal(navigations.length, 0);
  open.props.onPress(); assert.equal(navigations[0].params.rideId, ride.id);
});

test('a rejected ride read never falls back to formerly accessible cached details', () => {
  const policy = evaluate(fs.readFileSync(path.join(__dirname, '../lib/ride-read.ts'), 'utf8'), {});
  for (const status of [401, 403, 404]) {
    const Screen = component('../app/rides/[rideId].tsx', 'RideDetail', {
      ...elements, ...tokens, ...policy,
      useLocalSearchParams: () => ({ rideId: ride.id }),
      useRedline: () => ({ uid: 'owner', rides: [ride], isLoading: false, isError: false }),
      useWrite: () => ({}), useUsage: () => ({}), useCheer: () => ({}), useState: initial => [initial, () => {}],
      viewerEntityKey: () => ['detail', 'owner'],
      useGetRedlineEntity: () => ({ data: ride, error: { status }, isLoading: false }),
    });
    assert.ok(walk(Screen()).some(n => n.type === 'EmptyState' && n.props.title === 'Ride not found'));
  }
});

function privacyEditor(update, onRefresh) {
  const state = [], refs = []; let stateCursor = 0, refCursor = 0;
  const saved = { ...ride, visibility: 'crew', visibility_revision: '00000000-0000-4000-8000-000000000001' };
  const Editor = component('rides.tsx', 'RideVisibilityEditor', {
    ...elements, ...tokens, Panel: 'Panel', Caps: 'Caps', Body: 'Body', VisibilityPicker: 'VisibilityPicker', CommunityScreeningNotice: 'CommunityScreeningNotice',
    useWrite: () => ({ update }),
    useState(initial) { const i = stateCursor++; if (!(i in state)) state[i] = initial; return [state[i], v => { state[i] = v; }]; },
    useRef(initial) { const i = refCursor++; if (!refs[i]) refs[i] = { current: initial }; return refs[i]; },
    errMsg: (error, text) => error?.data?.error ?? text, success() {}, warn() {},
  });
  return { saved, render() { stateCursor = 0; refCursor = 0; return walk(Editor({ ride: saved, onRefresh })); } };
}
test('an uncertain PATCH hides audience choices until a successful authoritative refresh', async () => {
  let server = 'crew', writes = 0, offline = true;
  const h = privacyEditor(async () => { writes++; server = 'public'; throw Error('response lost after commit'); },
    async () => { if (offline) throw Error('offline'); h.saved.visibility = server; });
  await h.render().find(n => n.type === 'VisibilityPicker').props.onChange('public');
  let tree = h.render();
  assert.ok(!tree.some(n => n.type === 'VisibilityPicker'));
  await tree.find(n => n.props.testID === 'refresh-ride-privacy').props.onPress();
  assert.ok(!h.render().some(n => n.type === 'VisibilityPicker'), 'Failed refresh must remain unconfirmed');
  offline = false;
  await h.render().find(n => n.props.testID === 'refresh-ride-privacy').props.onPress();
  tree = h.render();
  assert.equal(tree.find(n => n.type === 'VisibilityPicker').props.value, 'public');
  assert.equal(writes, 1, 'Refresh must not retry the PATCH');
});
test('rapid audience taps cannot dispatch concurrent privacy mutations', async () => {
  let complete, writes = 0;
  const h = privacyEditor(() => { writes++; return new Promise(resolve => { complete = resolve; }); }, async () => {});
  const picker = h.render().find(n => n.type === 'VisibilityPicker');
  const first = picker.props.onChange('public');
  await picker.props.onChange('private');
  assert.equal(writes, 1);
  complete(); await first;
});

test('a stale rendered choice sends its own revision, then waits for a fresh explicit choice after conflict', async () => {
  const changes = [];
  const conflict = 'Privacy changed on another device. Refresh privacy and choose again.';
  const h = privacyEditor(async (_entity, _id, data) => {
    changes.push(data);
    if (changes.length === 1) throw { status: 409, data: { error: conflict } };
  }, async () => {
    h.saved.visibility = 'private';
    h.saved.visibility_revision = '00000000-0000-4000-8000-000000000003';
  });
  const stale = h.render().find(node => node.type === 'VisibilityPicker');
  h.saved.visibility_revision = '00000000-0000-4000-8000-000000000002';
  await stale.props.onChange('public');
  assert.equal(changes[0].expected_visibility_revision, '00000000-0000-4000-8000-000000000001');
  let tree = h.render();
  assert.ok(!tree.some(node => node.type === 'VisibilityPicker'));
  assert.ok(tree.some(node => node.type === 'Body' && node.props.children === conflict));
  await tree.find(node => node.props.testID === 'refresh-ride-privacy').props.onPress();
  tree = h.render();
  assert.equal(tree.find(node => node.type === 'VisibilityPicker').props.value, 'private');
  assert.equal(changes.length, 1, 'Refreshing must not silently resend the stale choice');
  await tree.find(node => node.type === 'VisibilityPicker').props.onChange('crew');
  assert.equal(changes.length, 2);
  assert.equal(changes[1].expected_visibility_revision, '00000000-0000-4000-8000-000000000003');
});

test('a legacy or incomplete ride snapshot cannot change privacy until its revision is refreshed', async () => {
  let writes = 0;
  const h = privacyEditor(async () => { writes++; }, async () => {
    h.saved.visibility_revision = '00000000-0000-4000-8000-000000000004';
  });
  delete h.saved.visibility_revision;
  assert.ok(!h.render().some(node => node.type === 'VisibilityPicker'));
  await h.render().find(node => node.props.testID === 'refresh-ride-privacy').props.onPress();
  await h.render().find(node => node.type === 'VisibilityPicker').props.onChange('private');
  assert.equal(writes, 1);
});
