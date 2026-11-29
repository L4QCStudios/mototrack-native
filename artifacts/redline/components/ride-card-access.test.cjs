const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const jsx = (type, props) => ({ type, props: props ?? {} });
const walk = node => Array.isArray(node) ? node.flatMap(walk)
  : node && typeof node === 'object' && node.type ? [node, ...walk(node.props.children)] : [];
function evaluate(text, globals) {
  const exports = {};
  const js = ts.transpileModule(text, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(js, { exports, require(name) {
    assert.equal(name, 'react/jsx-runtime'); return { jsx, jsxs: jsx };
  }, ...globals });
  return exports;
}
function component(file, name, globals) {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = source.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === name);
  assert.ok(fn, 'Actual component must exist');
  const module = evaluate(fn.getText(source), globals);
  return module[name] ?? module.default;
}
const elements = Object.fromEntries([
  'View', 'Text', 'Pressable', 'RideCardFrame', 'Avatar', 'Chip', 'EventChip', 'GroupChip',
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
      getGetRedlineEntityQueryKey: () => ['detail'],
      useGetRedlineEntity: () => ({ data: ride, error: { status }, isLoading: false }),
    });
    assert.ok(walk(Screen()).some(n => n.type === 'EmptyState' && n.props.title === 'Ride not found'));
  }
});
