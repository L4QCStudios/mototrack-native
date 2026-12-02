const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const jsx = (type, props) => ({ type, props });
function nodes(n) {
  if (!n || typeof n !== 'object') return [];
  if (Array.isArray(n)) return n.flatMap(nodes);
  return [n, ...nodes(n.props?.children)];
}
function fixture() {
  let uid = 'account-a';
  const usage = { isPro: false, recPhase: 'idle', usage: {
    month: '2026-11', can_start: false, used: 5, allowed: 5, next_reset_at: '2026-12-01T00:00:00Z',
  } };
  const ui = new Proxy({}, { get: (_, k) => k });
  const ports = {
    react: {}, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@clerk/expo': { useAuth: () => ({ userId: uid }) },
    'expo-router': { router: { canGoBack: () => false, navigate() {} } },
    'react-native': ui,
    '@/components/ui': { ScreenTop: 'ScreenTop', SignInCTA: 'SignInCTA' },
    '@/components/pro-purchases': { ProPurchaseActions: 'ProPurchaseActions' },
    '@/components/LegalLinks': { LegalLinks: 'LegalLinks' },
    '@/lib/usage': { useUsage: () => usage, monthLabel: m => m },
    '@workspace/mototrack-ui/components/native/theme': { s: {}, C: {}, space: {}, T: { h3: { size: 18 } } },
  };
  for (const name of ['button', 'card', 'loading', 'typography']) ports['@workspace/mototrack-ui/components/native/' + name] = ui;
  const exports = {};
  const file = path.resolve(__dirname, '../app/upgrade.tsx');
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, Date, require(name) {
    if (!(name in ports)) throw Error('Unexpected dependency: ' + name);
    return ports[name];
  } });
  return { usage, account: id => { uid = id; }, render: () => nodes(exports.default()) };
}
test('free, exhausted and live ride screens have no actionable or simulated ad path', () => {
  const f = fixture();
  for (const recPhase of ['idle', 'live', 'finished']) {
    f.usage.recPhase = recPhase;
    const tree = f.render();
    const ad = tree.find(n => n.props.testID === 'watch-ad-unavailable');
    assert.equal(ad.props.disabled, true);
    assert.equal(ad.props.onPress, undefined);
    assert.ok(tree.some(n => n.props.testID === 'reward-unavailable'));
    assert.ok(!tree.some(n => n.type === 'Modal' || n.props.testID === 'sim-ad-complete'));
    assert.ok(tree.some(n => n.type === 'ProPurchaseActions'), 'Existing Pro controls remain');
  }
});
test('Pro and signed-out accounts never get an ad or completion control', () => {
  const f = fixture();
  f.usage.isPro = true;
  assert.ok(f.render().some(n => n.props.testID === 'pro-active'));
  assert.ok(!f.render().some(n => n.props.testID === 'watch-ad-unavailable'));
  f.account(null);
  assert.ok(f.render().some(n => n.type === 'SignInCTA'));
  assert.ok(!f.render().some(n => n.type === 'ProPurchaseActions' || n.props.testID === 'reward-unavailable'));
});
test('placeholder presentation is disabled in the shared usage provider', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../lib/usage.tsx'), 'utf8');
  assert.match(source, /const showAds = false/);
  assert.ok(!source.includes('setInterstitialOpen(true)'));
  assert.ok(!source.includes('useCompleteSimulatedRideReward'));
});
