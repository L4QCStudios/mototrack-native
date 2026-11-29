const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = __dirname;
function load(file, ports = {}, extra = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(root, file), 'utf8'), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, Error, JSON, ...extra, require(name) {
    if (!(name in ports)) throw new Error('Unexpected tour test import: ' + name);
    return ports[name];
  } });
  return exports;
}
const model = load('app-tour-model.ts');
const content = load('tour-content.ts');
const valid = { authenticated: true, startup: true, navigation: true, accountData: true, recordingReady: true,
  hasDraft: false, recordingBusy: false, overlay: false, foreground: true, pathname: '/' };
test('every readiness requirement is necessary; drafts, overlays and unsafe routes defer', () => {
  assert.equal(model.tourReady(valid), true);
  for (const key of ['authenticated','startup','navigation','accountData','recordingReady','foreground'])
    assert.equal(model.tourReady({ ...valid, [key]: false }), false, key);
  for (const key of ['hasDraft','recordingBusy','overlay'])
    assert.equal(model.tourReady({ ...valid, [key]: true }), false, key);
  for (const pathname of ['/login','/mfa','/events/some-id','https://example.com','/privacy'])
    assert.equal(model.tourReady({ ...valid, pathname }), false);
});
test('eligibility is account identity and explicit pending state, never empty ride counts', () => {
  for (const status of ['not_offered','completed','skipped'])
    assert.equal(model.automaticTour({ owner_id: 'a', status, version: 1 }, 'a', false), false);
  assert.equal(model.automaticTour({ owner_id: 'a', status: 'pending', version: 1 }, 'a', false), true);
  assert.equal(model.automaticTour({ owner_id: 'b', status: 'pending', version: 1 }, 'a', false), false);
  assert.equal(model.automaticTour({ owner_id: 'a', status: 'pending', version: 1 }, 'a', true), false);
});
function find(node, predicate) {
  if (!node) return;
  if (Array.isArray(node)) { for (const child of node) { const n = find(child, predicate); if (n) return n; } }
  else { if (predicate(node)) return node; return find(node.props?.children, predicate); }
}
function harness(options = {}) {
  let cells = [], cursor = 0, tree, dirty = false, effects = [], timers = new Map(), timerId = 0;
  let scopeKey;
  const cleanups = [], requests = [], navigation = [], writes = [];
  const env = { user: 'a', startup: true, path: '/', session: { id: 's', currentTask: null },
    state: { owner_id: 'a', status: 'pending', version: 1 }, queryError: false, blockers: 0,
    rec: { ready: true, busy: false, draft: null }, data: { uid: 'a', me: {}, isLoading: false, isError: false }, ...options };
  function state(initial) {
    const i = cursor++;
    if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
    return [cells[i], v => { const next = typeof v === 'function' ? v(cells[i]) : v; if (next !== cells[i]) { cells[i] = next; dirty = true; } }];
  }
  const react = { createContext: () => ({ Provider: 'Provider' }), useContext: () => null, useState: state,
    useRef: v => state({ current: v })[0], useEffect: (fn, deps) => {
      const i = cursor++, previous = cells[i];
      if (!previous || !deps || deps.some((d, n) => !Object.is(d, previous[n]))) {
        cells[i] = deps; effects.push(() => { cleanups[i]?.(); cleanups[i] = fn(); });
      }
    } };
  const jsx = (type, props, key) => ({ type, props, key });
  const ports = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { View: 'View', AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    '@clerk/expo': { useAuth: () => ({ userId: env.user, isLoaded: true, isSignedIn: !!env.user }), useSession: () => ({ session: env.session }) },
    '@tanstack/react-query': { useQueryClient: () => ({ setQueryData: (key, result) => { writes.push({ key, result }); env.state = result; } }) },
    '@workspace/api-client-react': { getGetAppTourQueryKey: () => ['/api/redline/app-tour'],
      useGetAppTour: () => ({ data: env.state, isLoading: false, isError: env.queryError, isFetching: !!env.queryFetching }),
      useUpdateAppTour: () => ({ mutateAsync: async input => { requests.push(input.data); return env.save ? env.save(input.data) : { ...input.data, version: 1 }; } }) },
    'expo-router': { usePathname: () => env.path, useRootNavigationState: () => ({ key: 'root' }),
      router: { navigate: route => { navigation.push(route); env.path = route; } } },
    '@/components/AppTourView': { AppTourView: 'AppTourView', AppTourResume: 'AppTourResume' },
    './data': { useRedline: () => env.data, errMsg: () => 'Not remembered' },
    './app-tour-model': model, './presentation': { usePresentation: () => ({ blockers: env.blockers }) },
    './recording/provider': { useRecording: () => env.rec }, './tour-content': content,
    './usage': { useUsage: () => ({ interstitialOpen: false }) },
    '@workspace/mototrack-ui/components/native/theme': { space: {} },
  };
  const lib = load('app-tour.tsx', ports, { setTimeout: fn => { const id = ++timerId; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id) });
  function render() {
    let count = 0;
    do {
      dirty = false; cursor = 0;
      const scope = lib.AppTourProvider({ children: 'app', startupReady: env.startup });
      if (scopeKey !== undefined && scopeKey !== scope.key) {
        cleanups.forEach(fn => fn?.()); cleanups.length = 0; cells = []; cursor = 0;
      }
      scopeKey = scope.key;
      tree = scope.type(scope.props);
      const pending = effects; effects = []; pending.forEach(fn => fn());
      if (++count > 20) throw new Error('Tour rerender loop');
    } while (dirty);
    return tree;
  }
  render();
  return { env, requests, navigation, writes, render, view: () => find(render(), n => n.type === 'AppTourView').props,
    context: () => render().props.value,
    auto() { render(); const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); render(); },
    banner: () => find(render(), n => n.type === 'AppTourResume')?.props,
    unmount() { cleanups.forEach(fn => fn?.()); },
  };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('new accounts wait for startup, data, sheets and recordings before auto-offer', () => {
  const h = harness({ startup: false }); h.auto(); assert.equal(h.view().visible, false);
  h.env.startup = true; h.env.blockers = 1; h.auto(); assert.equal(h.view().visible, false);
  h.env.blockers = 0; h.env.rec.draft = { status: 'paused' }; h.auto(); assert.equal(h.view().visible, false);
  h.env.rec.draft = null; h.auto(); assert.equal(h.view().visible, true);
});
test('incomplete account tasks and mismatched account data defer the tour', () => {
  const h = harness({ session: { currentTask: {} } }); h.auto(); assert.equal(h.view().visible, false);
  h.env.session = { currentTask: null }; h.env.data.uid = 'b'; h.auto(); assert.equal(h.view().visible, false);
});
test('automatic offer waits for foreground refresh instead of trusting another device stale pending state', () => {
  const h = harness({ queryFetching: true }); h.auto();
  assert.equal(h.view().visible, false); assert.equal(h.context().blockConsent, true);
  h.env.state = { ...h.env.state, status: 'completed' }; h.env.queryFetching = false;
  h.auto(); assert.equal(h.view().visible, false);
  const pending = harness({ queryFetching: true }); pending.auto(); assert.equal(pending.view().visible, false);
  pending.env.queryFetching = false; pending.auto(); assert.equal(pending.view().visible, true);
});
test('legacy accounts never auto-open but can replay explicitly', () => {
  const h = harness({ state: { owner_id: 'a', status: 'not_offered', version: 1 } });
  h.auto(); assert.equal(h.view().visible, false);
  h.context().replay(); h.auto(); assert.equal(h.view().visible, true);
});
test('Back, Next, Explore and Continue retain progress without starting any ride', () => {
  const h = harness(); h.auto(); h.view().onNext(); assert.equal(h.view().step, 1);
  h.view().onExplore(); assert.deepEqual(h.navigation, ['/record']); assert.equal(h.view().visible, false);
  h.banner().onResume(); assert.equal(h.view().step, 1); assert.equal(h.view().visible, true);
  h.view().onBack(); assert.equal(h.view().step, 0); assert.equal(h.requests.length, 0);
});
for (const [action, status] of [['onFinish','completed'],['onSkip','skipped']]) {
  test(action + ' persists its exact choice and stays closed after a new mount', async () => {
    const h = harness(); h.auto(); h.view()[action](); await settle();
    assert.equal(h.requests.length, 1); assert.equal(h.requests[0].status, status);
    assert.equal(h.view().visible, false);
    const next = harness({ state: h.env.state }); next.auto(); assert.equal(next.view().visible, false);
  });
}
test('failed persistence does not claim completion, trap, or immediately reopen', async () => {
  const h = harness({ save: async () => { throw new Error('offline'); } }); h.auto(); h.view().onSkip(); await settle();
  assert.equal(h.view().visible, true); assert.ok(h.view().error); assert.equal(h.env.state.status, 'pending'); assert.equal(h.writes.length, 0);
  h.view().onCloseForNow(); h.auto(); assert.equal(h.view().visible, false);
  const restart = harness({ state: h.env.state }); restart.auto(); assert.equal(restart.view().visible, true);
});
test('pending saves ignore double taps and late success after sign-out', async () => {
  let resolve; const pending = new Promise(r => resolve = r);
  const h = harness({ save: () => pending }); h.auto(); h.view().onSkip(); h.view().onSkip();
  assert.equal(h.requests.length, 1); assert.equal(h.view().busy, true);
  h.unmount(); resolve({ owner_id: 'a', status: 'skipped', version: 1 }); await settle(); assert.equal(h.writes.length, 0);
});
test('a hanging response releases controls after the confirmation deadline', async () => {
  const h = harness({ save: () => new Promise(() => {}) }); h.auto(); h.view().onSkip(); h.auto(); await settle();
  assert.equal(h.view().busy, false); assert.ok(h.view().error); assert.equal(h.writes.length, 0);
  h.view().onCloseForNow(); assert.equal(h.view().visible, false);
});
test('account switching resets interaction state rather than showing another account tour', () => {
  const h = harness(); h.auto(); h.view().onNext(); assert.equal(h.view().step, 1);
  h.env.user = 'b'; h.env.data = { ...h.env.data, uid: 'b' };
  h.env.state = { owner_id: 'b', status: 'not_offered', version: 1 };
  h.auto(); assert.equal(h.view().visible, false); assert.equal(h.view().step, 0);
  assert.equal(h.context().blockConsent, false);
});
test('recording and other overlays hide an open tour without completing or discarding it', () => {
  const h = harness(); h.auto(); h.view().onNext();
  h.env.rec.draft = { status: 'recording' }; assert.equal(h.view().visible, false);
  h.env.rec.draft = null; h.env.blockers = 1; assert.equal(h.view().visible, false);
  h.env.blockers = 0; assert.equal(h.view().visible, true); assert.equal(h.view().step, 1);
  assert.equal(h.requests.length, 0);
});
test('separate social consent stays blocked for the tour session, without changing consent', async () => {
  const h = harness(); h.auto(); assert.equal(h.context().blockConsent, true);
  h.view().onSkip(); await settle(); assert.equal(h.context().blockConsent, true);
  assert.deepEqual(Object.keys(h.requests[0]).sort(), ['owner_id', 'status']);
});
test('content describes samples, real prerequisites and no invented event gate', () => {
  const text = JSON.stringify(content.TOUR_STEPS);
  assert.match(text, /GPS location samples/); assert.match(text, /not rewards, money, achievements or ride credits/);
  assert.match(text, /not an automatic bike eligibility check/);
  for (const step of content.TOUR_STEPS) assert.ok(model.TOUR_ROUTES.includes(step.route));
});
test('the real native tour surface is scrollable, labelled, motion-free and busy-safe', () => {
  const jsx = (type, props) => ({ type, props });
  const view = load('../components/AppTourView.tsx', {
    '@/lib/localization/runtime': {
      useLocaleSnapshot: () => ({ direction: 'ltr' }),
      tr: (message, parameters = {}) => message.replace(/\{(\w+)\}/g, (token, key) => String(parameters[key] ?? token)),
    },
    react: { useEffect() {} }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Modal: 'Modal', Platform: { OS: 'ios' }, ScrollView: 'ScrollView', Text: 'Text', View: 'View' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 20, bottom: 34 }) },
    '@workspace/mototrack-ui/components/native/alert': { Alert: 'Alert' },
    '@workspace/mototrack-ui/components/native/button': { Button: 'Button' },
    '@workspace/mototrack-ui/components/native/card': { Panel: 'Panel' },
    '@workspace/mototrack-ui/components/native/theme': { C: {}, M: {}, radii: {}, s: {}, space: {} },
    '@workspace/mototrack-ui/components/native/typography': { Body: 'Body', Caps: 'Caps', Heading: 'Heading' },
    '@/lib/tour-content': content,
  });
  let skipped = 0;
  const tree = view.AppTourView({ visible: true, step: 0, busy: true, error: null, onSkip: () => skipped++ });
  assert.equal(tree.props.animationType, 'none');
  assert.ok(find(tree, n => n.type === 'ScrollView'));
  assert.equal(find(tree, n => n.props?.accessibilityRole === 'progressbar').props.accessibilityValue.max, 6);
  assert.ok(find(tree, n => n.props?.testID === 'tour-skip').props.disabled);
  assert.ok(find(tree, n => n.props?.testID === 'tour-back').props.disabled);
  tree.props.onRequestClose(); assert.equal(skipped, 0);
});
test('iOS sheet presence blocks the tour until native dismissal finishes', () => {
  let presented = false, blocked;
  const jsx = (type, props) => ({ type, props });
  const { Sheet } = load('../components/Sheet.tsx', {
    '@/lib/localization/runtime': { useLocaleSnapshot: () => ({ direction: 'ltr' }) },
    react: { useState: () => [presented, value => { presented = value; }] },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@expo/vector-icons': {}, '@workspace/mototrack-ui/components/native/button': { IconButton: 'IconButton' },
    'expo-image-picker': {}, '@/components/media': {},
    'react-native': { Modal: 'Modal', Platform: { OS: 'ios' }, View: 'View' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/components/KeyboardAwareScrollViewCompat': { KeyboardAwareScrollViewCompat: 'Scroll' },
    '@workspace/mototrack-ui/components/native/haptics': { tick() {} },
    '@workspace/mototrack-ui/components/native/theme': { C: {}, M: {}, space: {} },
    '@workspace/mototrack-ui/components/native/typography': { Caps: 'Caps', Heading: 'Heading' },
    '@/lib/data': {}, '@/lib/presentation': { usePresentationBlocker: value => { blocked = value; } },
  });
  let tree = Sheet({ open: true }); assert.equal(blocked, true); tree.props.onShow();
  tree = Sheet({ open: false }); assert.equal(blocked, true);
  tree.props.onDismiss(); Sheet({ open: false }); assert.equal(blocked, false);
});
test('passively opening Home checks permission; only the explicit location action requests it', async () => {
  const file = path.resolve(root, '../app/(tabs)/index.tsx');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hook = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'useCoords');
  let cursor = 0, effect, asks = 0, checks = 0;
  const cells = [], exports = {};
  const code = ts.transpileModule('export ' + hook.getText(source), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, DENVER: { lat: 0, lng: 0 }, useEffect: fn => { effect = fn; },
    useState: initial => { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; }]; },
    Location: { getForegroundPermissionsAsync: async () => { checks++; return { granted: false, canAskAgain: true }; },
      requestForegroundPermissionsAsync: async () => { asks++; return { granted: false, canAskAgain: false }; } } });
  const initial = exports.useCoords(); effect(); await settle();
  assert.equal(checks, 1); assert.equal(asks, 0);
  initial.locate(); cursor = 0; exports.useCoords(); effect(); await settle(); assert.equal(asks, 1);
});
test('saved trimming does not leave Profile replay permanently blocked', () => {
  const file = path.resolve(root, '../app/profile.tsx');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let expression;
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'usePresentationBlocker') expression = node.arguments[0].getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source); assert.ok(expression);
  const exports = {};
  const code = ts.transpileModule('export const blocked = (f, me, busy = false) => (' + expression + ');',
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports });
  const me = { display_name: 'Rider', handle: 'rider', region: 'Town', bio: 'Rides', experience: 'Everyday rider' };
  const f = { display_name: ' Rider ', handle: 'rider ', region: ' Town', bio: 'Rides ', experience: 'Everyday rider', avatar: [] };
  assert.equal(exports.blocked(f, me), false);
  assert.equal(exports.blocked({ ...f, bio: 'Unsaved words' }, me), true);
  assert.equal(exports.blocked(f, me, true), true);
});
