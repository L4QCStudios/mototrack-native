const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function harness(compact = true) {
  const h = { shares: [], copies: [], failures: false, copyFailure: false, pending: null };
  const state = []; let index = 0;
  const react = {
    useState(value) { const i = index++; if (!state[i]) state[i] = { value };
      return [state[i].value, next => { state[i].value = next; }]; },
    useRef(value) { const i = index++; return state[i] ??= { current: value }; },
  };
  const filename = path.join(__dirname, 'crew.tsx');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, setTimeout() {}, require(id) {
    if (id === 'react') return react;
    if (id === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (id === 'react-native') return { Platform: { OS: 'ios' }, View: 'View', Share: { share: async content => {
      h.shares.push(content); if (h.failures) throw Error('Unavailable'); if (h.pending) await h.pending; return { action: 'dismissedAction' };
    } } };
    if (id === 'expo-linking') return { createURL: (route, { queryParams }) => {
      h.route = route; h.code = queryParams.code;
      return 'exps://preview.example/--' + route + '?code=' + encodeURIComponent(queryParams.code);
    } };
    if (id === 'expo-clipboard') return { setStringAsync: async text => {
      if (h.copyFailure) throw Error('Denied'); h.copies.push(text);
    } };
    if (id === '@/lib/geo') return { qrUrl: link => link };
    if (id.endsWith('/theme')) return { C: {}, M: {}, T: { h2: {} }, space: {}, s: {} };
    if (id.endsWith('/haptics')) return { tap() {}, success() {} };
    return new Proxy({}, { get: (_, key) => key });
  } }, { filename });
  const rider = { friend_code: 'RDL-AB12' };
  h.tree = () => { index = 0; return exports.FriendQrCard({ rider, compact }); };
  h.find = id => {
    function find(node) {
      if (Array.isArray(node)) return node.map(find).find(Boolean);
      if (!node || typeof node !== 'object') return null;
      return node.props?.testID === id ? node : find(node.props?.children);
    }
    return find(h.tree());
  };
  h.rider = rider;
  return h;
}
test('Home and Crew both expose a one-tap invitation to the actual add-rider route', async () => {
  for (const compact of [true, false]) {
    const h = harness(compact);
    const button = h.find('invite-buddy');
    assert.equal(button.props.label, 'Invite your riding buddy');
    await button.props.onPress();
    assert.equal(h.route, '/riders/add'); assert.equal(h.code, h.rider.friend_code);
    assert.equal(h.shares.length, 1);
    assert.equal(h.shares[0].message.split('exps://').length, 2, 'include the URL only once');
    assert.ok(h.shares[0].message.endsWith('?code=RDL-AB12'));
    assert.equal(h.copies.length, 0, 'dismissing the share sheet does not silently copy');
  }
});
test('unsupported sharing copies the invite, but failed clipboard access never claims success', async () => {
  const h = harness(false); h.failures = true;
  await h.find('invite-buddy').props.onPress();
  assert.equal(h.copies.length, 1); assert.equal(h.find('copy-link').props.label, 'Copied');
  h.copyFailure = true;
  await h.find('invite-buddy').props.onPress();
  assert.equal(h.find('copy-link').props.label, 'Copy link');
  assert.ok(JSON.stringify(h.tree()).includes('The text could not be copied. Try again.'));
});
test('duplicate taps are ignored and missing rider codes cannot be shared', async () => {
  const h = harness();
  let finish; h.pending = new Promise(resolve => { finish = resolve; });
  const run = h.find('invite-buddy').props.onPress();
  await h.find('invite-buddy').props.onPress(); assert.equal(h.shares.length, 1);
  finish(); await run;
  h.rider.friend_code = '';
  assert.equal(h.find('invite-buddy').props.disabled, true);
  await h.find('invite-buddy').props.onPress(); assert.equal(h.shares.length, 1);
});
