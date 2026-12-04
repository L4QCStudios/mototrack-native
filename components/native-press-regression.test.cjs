const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');
const babel = require('@babel/core');

// Use Expo's existing compiler plugins; no additional test/native dependencies.
const expoRequire = createRequire(require.resolve('expo/package.json'));
const presetRequire = createRequire(expoRequire.resolve('babel-preset-expo/package.json'));
const rnPresetRequire = createRequire(presetRequire.resolve('@react-native/babel-preset/package.json'));
const rnRoot = path.dirname(require.resolve('react-native/package.json'));
function flow(relative, dependencies = {}) {
  const filename = path.join(rnRoot, relative);
  const { code } = babel.transformSync(readFileSync(filename, 'utf8'), {
    filename, babelrc: false, configFile: false,
    plugins: [[rnPresetRequire.resolve('flow-parser/babel-plugin'), { parseLangTypes: 'flow', reactRuntimeTarget: '19' }],
      rnPresetRequire.resolve('@babel/plugin-transform-flow-strip-types'),
      rnPresetRequire.resolve('@babel/plugin-transform-modules-commonjs')],
  });
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module, exports: module.exports, __DEV__: true, console,
    require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error('Unexpected native dependency: ' + name);
    },
  }, { filename });
  return module.exports;
}
// Real installed Fabric diff and transform validation, not a guessed null guard.
const flatten = flow('Libraries/StyleSheet/flattenStyle.js').default;
const deepDiffer = flow('Libraries/Utilities/differ/deepDiffer.js');
const processTransform = flow('Libraries/StyleSheet/processTransform.js', {
  '../Utilities/stringifySafe': { default: JSON.stringify },
  invariant: createRequire(path.join(rnRoot, 'package.json'))('invariant'),
}).default;
const fabric = flow('Libraries/ReactNative/ReactFabricPublicInstance/ReactNativeAttributePayload.js', {
  '../../StyleSheet/flattenStyle': { default: flatten, __esModule: true },
  '../../Utilities/differ/deepDiffer': deepDiffer,
});
const attributes = { style: { transform: { process: processTransform }, opacity: true } };
const update = (prev, next) => fabric.diff({ style: prev }, { style: next }, attributes);
const plain = value => JSON.parse(JSON.stringify(value));
const jsx = (type, props) => ({ type, props });
function find(node, predicate) {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map(n => find(n, predicate)).find(Boolean);
  if (predicate(node)) return node;
  return Object.values(node.props ?? {}).map(n => find(n, predicate)).find(Boolean);
}

// Only renderer/hooks, routing, haptics and data ports are isolated. Component
// and screen source plus Fabric processing run as installed. No device claims.
function harness({ signedIn = false, checking = false } = {}) {
  const actions = [], haptics = [], states = [];
  let focused = false, cursor = 0;
  const theme = {
    C: new Proxy({}, { get: (_, key) => String(key) }),
    M: { border: 1, focus: 2, buttonHeight: 48, touch: 48, buttonPadX: 28, icon: 20 },
    FONTS: { bodySemi: 'test-font' }, T: { body: { size: 16, line: 24 }, h3: {} },
    radii: { control: 12, card: 20 }, space: new Proxy({}, { get: () => 8 }),
    s: { iconBtn: {} },
    useFocusRing: () => ({
      focusProps: { onFocus() { focused = true; }, onBlur() { focused = false; } },
      ring: focused ? { outlineWidth: 2, outlineColor: 'test-focus' } : null,
    }),
  };
  const react = {
    useRef: value => ({ current: value }),
    useEffect() {},
    useCallback: fn => fn,
    useState(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = value; }];
    },
  };
  const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'Spinner',
    StyleSheet: { flatten } };
  const data = { uid: signedIn ? 'test-owner' : null, myRides: [], myBikes: [], rides: [],
    crewIds: [], events: [], rsvps: [], isLoading: false };
  const modules = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native,
    '@expo/vector-icons': { Feather: 'Feather' },
    './theme': theme, './haptics': { tap: () => haptics.push('tap'), thud: () => haptics.push('thud') },
    './localization': { useScriptStyle: () => ({}) },
    'expo-router': { router: { navigate: route => actions.push(route), push: route => actions.push(route) },
      useFocusEffect() {}, useIsFocused: () => true },
    '@tanstack/react-query': { useQueryClient: () => ({}) },
    '@/lib/api-client-react': { useGetMyEvents: () => ({ data: { events: [] } }),
      useGetNearbyEvents: () => ({ data: { events: [] } }) },
    '@/lib/ride-metrics': { formatRideTime: () => '0:00', formatSpeed: () => '0.0', sumRecordedRideSeconds: () => 0 },
    '@/lib/localization/runtime': { trCount: (_, count) => String(count) },
    '@/lib/data': { useRedline: () => data, useWrite: () => ({}) },
    '@/lib/usage': { useStartRide: () => ({ checking, start: () => actions.push('record') }) },
    '@/lib/geo': new Proxy({}, { get: () => () => '' }),
  };
  function load(filename) {
    const exports = {};
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(code, { exports, require(name) {
      if (name in modules) return modules[name];
      if (name.endsWith('/native/theme')) return theme;
      // Unrendered child elements are opaque; no network, camera or auth calls.
      return new Proxy({}, { get: (_, key) => 'Stub:' + String(key) });
    } }, { filename });
    return exports;
  }
  const button = load(path.resolve(__dirname, '../lib/mototrack-ui/src/components/native/button.tsx'));
  const card = load(path.resolve(__dirname, '../lib/mototrack-ui/src/components/native/card.tsx'));
  modules['./card'] = card;
  modules['@/lib/mototrack-ui/src/components/native/button'] = button;
  modules['@/lib/mototrack-ui/src/components/native/card'] = card;
  return {
    ...button, ...card, actions, haptics, states, load,
    render(Component, props = {}) { cursor = 0; return Component(props); },
    pressable(tree) { return find(tree, n => n.type === 'Pressable'); },
  };
}
function cycle(pressable, { activate = false } = {}) {
  const style = pressed => pressable.props.style({ pressed });
  const rest = style(false), down = style(true), released = style(false);
  assert.ok(Array.isArray(flatten(rest).transform), 'Resting transform must remain explicit');
  assert.doesNotThrow(() => update(rest, down));
  assert.doesNotThrow(() => update(down, released));
  if (activate && !pressable.props.disabled) pressable.props.onPress();
  return flatten(released);
}

test('installed Fabric reproduces the reported forEach-null failure', () => {
  assert.throws(() => update({ transform: [{ translateY: 1 }] }, { transform: undefined }), /forEach/);
});
test('all button variants survive repeated press-release and focus transitions', () => {
  const h = harness();
  for (const variant of ['primary', 'default', 'outline', 'ghost', 'danger', 'soft',
    'secondary', 'neutral', 'destructive', 'link']) {
    let count = 0;
    for (let i = 0; i < 10; i++) {
      const p = h.pressable(h.render(h.Button, { label: 'Action', variant, onPress: () => count++ }));
      p.props.onFocus();
      const focused = h.pressable(h.render(h.Button, { label: 'Action', variant, onPress: () => count++ }));
      assert.equal(cycle(focused, { activate: true }).outlineWidth, 2);
      focused.props.onBlur();
    }
    assert.equal(count, 10);
  }
  assert.equal(h.haptics.filter(x => x === 'thud').length, 20);
  assert.equal(h.haptics.filter(x => x === 'tap').length, 80);
});
test('cancelled presses reset safely without invoking actions or haptics', () => {
  const h = harness();
  let calls = 0;
  const p = h.pressable(h.render(h.Button, { label: 'Sign in', onPress: () => calls++ }));
  for (let i = 0; i < 30; i++) assert.deepEqual(plain(cycle(p).transform), [{ translateY: 0 }]);
  assert.equal(calls, 0);
  assert.equal(h.haptics.length, 0);
});
test('disabling/loading a held button keeps transforms valid and native activation disabled', () => {
  const h = harness();
  let calls = 0;
  const held = h.pressable(h.render(h.Button, { label: 'Save', onPress: () => calls++ }));
  for (const blocked of [{ disabled: true }, { loading: true }]) {
    const p = h.pressable(h.render(h.Button, { label: 'Save', ...blocked, onPress: () => calls++ }));
    assert.equal(p.props.disabled, true);
    assert.equal(p.props.accessibilityState.disabled, true);
    assert.doesNotThrow(() => update(held.props.style({ pressed: true }), p.props.style({ pressed: false })));
    cycle(p, { activate: true });
  }
  assert.equal(calls, 0);
  assert.equal(h.haptics.length, 0);
});
test('card and its aliases keep identity transforms and existing actions', () => {
  const h = harness();
  for (const Component of [h.Card, h.Panel, h.CutBox]) {
    let calls = 0;
    let tree = h.render(Component, { onPress: () => calls++ });
    if (tree.type === h.Card) tree = h.render(h.Card, tree.props);
    const p = h.pressable(tree);
    for (let i = 0; i < 10; i++) assert.deepEqual(plain(cycle(p, { activate: true }).transform), [{ scale: 1 }]);
    cycle(p); // cancellation
    assert.equal(calls, 10);
  }
  assert.equal(h.haptics.length, 30);
  assert.equal(h.render(h.Card).type, 'View');
});
test('card restores caller transforms after release and preserves focus styling', () => {
  const h = harness();
  const props = { onPress() {}, style: [{ padding: 7 }, { transform: [{ rotate: '15deg' }] }] };
  const p = h.pressable(h.render(h.Card, props));
  p.props.onFocus();
  const focused = h.pressable(h.render(h.Card, props));
  const style = cycle(focused);
  assert.deepEqual(plain(style.transform), [{ rotate: '15deg' }]);
  assert.equal(style.padding, 7);
  assert.equal(style.outlineWidth, 2);
});
test('actual Home sign-in button releases safely and routes to login', () => {
  const h = harness();
  const Home = h.load(path.join(__dirname, '../app/(tabs)/index.tsx')).default;
  const entry = find(h.render(Home), n => n.props?.testID === 'start-ride');
  const p = h.pressable(h.render(h.Button, entry.props));
  cycle(p, { activate: true });
  assert.deepEqual(h.actions, ['/login']);
});
test('actual Events buttons release safely for guests and signed-in riders', () => {
  for (const signedIn of [false, true]) {
    const h = harness({ signedIn });
    const Events = h.load(path.join(__dirname, '../app/(tabs)/events.tsx')).default;
    const tree = h.render(Events);
    const entry = find(tree, n => n.props?.testID === 'plan-ride');
    cycle(h.pressable(h.render(h.Button, entry.props)), { activate: true });
    if (signedIn) {
      assert.equal(h.states[0], true, 'Signed-in rider opens the existing event form');
      assert.deepEqual(h.actions, []);
    } else assert.deepEqual(h.actions, ['/login']);
  }
});
