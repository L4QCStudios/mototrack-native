const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const sdk = path.dirname(require.resolve('expo-router/package.json'));
const { StackRouter } = require(path.join(sdk, 'build/react-navigation/routers/StackRouter.js'));
const { RouterActionHandling } = require(path.join(sdk, 'build/react-navigation/routers/types.js'));
const jsx = (type, props) => ({ type, props });
function evaluate(source, filename, modules, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(source, { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, URL, ...globals, require(name) {
    if (name in modules) return modules[name];
    throw new Error('Unexpected auth test dependency: ' + name);
  } }, { filename });
  return exports;
}
const Stack = { Screen: 'Screen', Protected: 'Protected' };
const theme = { C: {}, M: {}, s: {}, space: {} };
const rootFile = path.join(root, 'app/_layout.tsx');
const parsed = ts.createSourceFile(rootFile, fs.readFileSync(rootFile, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
test('cold-start anchor resolves to the existing Home tabs without replacing deep links', () => {
  const settings = parsed.statements.find(n => ts.isVariableStatement(n) &&
    n.declarationList.declarations.some(d => d.name.getText(parsed) === 'unstable_settings'));
  assert.ok(settings, 'The root navigator must declare its cold-start anchor');
  const actual = evaluate(settings.getText(parsed), rootFile, {}).unstable_settings;
  const { getLayoutAnchor } = require(path.join(sdk, 'build/layoutAnchor.js'));
  const node = {
    type: 'layout', contextKey: './_layout.tsx',
    children: [{ route: '(tabs)' }, { route: 'events/[eventId]' }],
    loadRoute: () => ({ unstable_settings: actual }),
  };
  assert.equal(getLayoutAnchor(node), '(tabs)');
  assert.ok(fs.existsSync(path.join(root, 'app/(tabs)/index.tsx')), 'Home must exist at /');
});
const navFunction = parsed.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'RootLayoutNav');
assert.ok(navFunction, 'Test the actual root navigator declaration, not a copied guard');
function declaredRoutes(signedIn, session) {
  const { RootLayoutNav } = evaluate('export ' + navFunction.getText(parsed), rootFile,
    { 'react/jsx-runtime': { jsx, jsxs: jsx } },
    { Stack, C: {}, useLocaleSnapshot: () => ({ direction: 'ltr' }), useAuth: () => ({ isSignedIn: signedIn }), useSession: () => ({ session }) });
  function visit(node) {
    if (!node) return [];
    if (Array.isArray(node)) return node.flatMap(visit);
    if (node.type === Stack.Protected && !node.props.guard) return [];
    if (node.type === Stack.Screen) return [node.props.name];
    return visit(node.props?.children);
  }
  return visit(RootLayoutNav());
}
const allNames = [...declaredRoutes(false, null), 'profile', 'events/[eventId]'];
const publicNames = [...declaredRoutes(true, { id: 'session' }), 'profile', 'events/[eventId]'];
const config = { routeParamList: {}, routeGetIdList: {} };
const stack = StackRouter({ initialRouteName: '(tabs)' });
function initial(names) {
  return { stale: false, key: 'root', type: 'stack', routeKeySeq: 100, routeNames: allNames,
    index: names.length - 1, routes: names.map((name, i) => ({ name, key: 'fixture-' + i })) };
}
function apply(state, action) {
  const result = stack.getStateForAction(state, action, config);
  assert.notEqual(result, RouterActionHandling.Unhandled, 'Navigation action must be handled');
  return result.state;
}
function harness({ platform = 'ios', session = { id: 'session' } } = {}) {
  let params = {}, failNavigation = false, activeOptions;
  const intents = [], web = [], states = [];
  const router = { dismissTo(href) {
    if (failNavigation) throw new Error('fixture navigation not ready');
    intents.push(href);
  } };
  for (const name of ['canDismiss', 'dismissAll', 'replace', 'push']) {
    router[name] = () => { throw new Error('Unexpected navigation: ' + name); };
  }
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useEffect: fn => fn(), useState: value => [value, next => states.push(next)] },
    'react-native': { Platform: { OS: platform }, Text: 'Text', View: 'View' },
    'expo-router': { router, useLocalSearchParams: () => params },
    '@clerk/expo': { useSSO: () => ({ async startSSOFlow() {
      return { createdSessionId: session.id, async setActive(options) {
        activeOptions = options;
        await options.navigate({ session, decorateUrl: u => u });
      } };
    } }) },
    'expo-auth-session': { makeRedirectUri: () => 'redline://sso-callback' },
    'expo-web-browser': { maybeCompleteAuthSession() {} },
    '@/components/KeyboardAwareScrollViewCompat': { KeyboardAwareScrollViewCompat: 'Scroll' },
    '@/components/ui': { ScreenTop: 'ScreenTop' },
    '@/components/LegalLinks': { LegalLinks: 'LegalLinks' },
    '@workspace/mototrack-ui/components/native/theme': theme,
  };
  for (const [file, names] of Object.entries({ alert: ['Message'], button: ['Button'], card: ['Panel'],
    logo: ['Logo'], typography: ['Caps', 'Heading'] })) {
    modules['@workspace/mototrack-ui/components/native/' + file] = Object.fromEntries(names.map(n => [n, n]));
  }
  const file = path.join(root, 'components/auth.tsx');
  const auth = evaluate(fs.readFileSync(file, 'utf8'), file, modules,
    { window: { location: { origin: 'https://app.example', replace: url => web.push(url) } } });
  return { ...auth, intents, web, session,
    start(returnTo) { params = returnTo === undefined ? {} : { returnTo }; auth.AuthShell({}); },
    complete(decorateUrl = u => u) { auth.finalizeNav({ session, decorateUrl }); },
    fail(value) { failNavigation = value; }, get activeOptions() { return activeOptions; },
  };
}
test('negative control: POP_TO_TOP is unhandled after auth remount leaves a single screen', () => {
  assert.equal(stack.getStateForAction(initial(['(tabs)']), { type: 'POP_TO_TOP' }, config), RouterActionHandling.Unhandled);
});
test('actual root guard removes completed auth history but preserves pending tasks and security settings', () => {
  for (const signedIn of [false, true]) {
    for (const session of [null, { id: 's', currentTask: { key: 'required' } }, { id: 's' }]) {
      const names = declaredRoutes(signedIn, session);
      for (const name of ['login', 'register', 'forgot-password', 'reset-password']) {
        assert.equal(names.includes(name), !signedIn || !session || !!session.currentTask);
      }
      assert.ok(names.includes('mfa'), 'Signed-in security settings must remain accessible');
    }
  }
});
for (const [label, history, destination] of [
  ['root', ['(tabs)', 'login'], '/'],
  ['nested tab', ['(tabs)', 'login'], '/feed'],
  ['direct auth deep link', ['login'], '/events/fixture'],
  ['password reset chain', ['login', 'forgot-password', 'reset-password'], '/profile'],
  ['MFA chain', ['(tabs)', 'login', 'mfa'], '/'],
  ['already changed stack', ['(tabs)'], '/events/fixture?source=crew#details'],
  ['not yet mounted', [], '/'],
]) {
  test(label + ': one destination-aware intent and no completed auth screens on Back', () => {
    const h = harness(); h.start(destination); h.complete();
    assert.equal(h.intents.length, 1);
    assert.equal(h.intents[0], destination);
    let state = apply(initial(history), { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: publicNames } });
    // The native href resolver itself is not rendered: feed is inside the tabs
    // route, event details have their own root route. Use the real stack reducer.
    const url = new URL(h.intents[0], 'https://app.example');
    const name = url.pathname.startsWith('/events/') ? 'events/[eventId]' : url.pathname === '/profile' ? 'profile' : '(tabs)';
    state = apply(state, { type: 'POP_TO', payload: { name, params: Object.fromEntries(url.searchParams) } });
    assert.equal(state.routes[state.index].name, name);
    assert.ok(state.routes.every(r => !['login', 'register', 'forgot-password', 'reset-password'].includes(r.name)));
    if (state.index > 0) {
      state = apply(state, { type: 'GO_BACK' });
      assert.ok(!['login', 'register', 'forgot-password', 'reset-password'].includes(state.routes[state.index].name));
    }
  });
}
test('return destination and navigation are retained when a synchronous queue operation fails', () => {
  const h = harness(); h.start('/profile'); h.fail(true);
  assert.throws(() => h.complete(), /not ready/);
  h.fail(false); h.complete();
  assert.deepEqual(h.intents, ['/profile']);
});
test('repeated completion for the same session cannot replace a custom return with Home', () => {
  const h = harness(); h.start('/events/fixture'); h.complete(); h.complete();
  assert.deepEqual(h.intents, ['/events/fixture']);
  h.session.id = 'next-session'; h.start('/profile'); h.complete();
  assert.deepEqual(h.intents, ['/events/fixture', '/profile']);
});
test('required session tasks neither navigate nor consume the intended return path', () => {
  const h = harness({ session: { id: 'session', currentTask: { key: 'required' } } });
  h.start('/profile'); h.complete(() => { throw new Error('Must not decorate while tasks remain'); });
  assert.equal(h.intents.length, 0);
  h.session.currentTask = null; h.complete();
  assert.deepEqual(h.intents, ['/profile']);
});
for (const [input, expected] of [
  [undefined, '/'], [['/profile'], '/'], ['https://evil.example/path', '/'],
  ['//evil.example', '/'], ['/\\evil.example', '/'], ['javascript:alert(1)', '/'],
  ['/login?returnTo=/profile', '/'], ['/register/', '/'], ['/forgot-password', '/'], ['/reset-password', '/'],
  ['/events/fixture?source=crew&access_token=fixture&returnTo=/login#details', '/events/fixture?source=crew#details'],
  ['/mfa', '/mfa'],
]) {
  test('safe return path: ' + JSON.stringify(input), () => assert.equal(harness().safeReturnTo(input), expected));
}
test('web completion preserves the Clerk-decorated URL and replaces the authentication history entry', () => {
  const h = harness({ platform: 'web' }); h.start('https://app.example/profile?source=crew');
  h.complete(u => 'https://app.example' + u + '&__clerk_fixture=1'); h.complete();
  assert.deepEqual(h.web, ['https://app.example/profile?source=crew&__clerk_fixture=1']);
  assert.equal(h.intents.length, 0);
});
test('Google activates its created session with the same guarded completion callback', async () => {
  const h = harness(); h.start('/profile');
  const tree = h.GoogleButton();
  await tree.props.children[0].props.onPress();
  assert.equal(h.activeOptions.navigate, h.finalizeNav);
  assert.deepEqual(h.intents, ['/profile']);
});
test('password, registration, reset and MFA completion still use Clerk finalize and the shared callback', () => {
  for (const file of ['login.tsx', 'register.tsx', 'reset-password.tsx', 'mfa.tsx']) {
    const source = fs.readFileSync(path.join(root, 'app', file), 'utf8');
    assert.match(source, /\.finalize\(\{ navigate: finalizeNav \}\)/);
    assert.match(source, /status === 'complete'/);
  }
});
