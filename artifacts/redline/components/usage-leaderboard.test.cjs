const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const file = path.join(__dirname, 'UsageLeaderboard.tsx');
const jsx = (type, props) => ({ type, props });
function harness({ eligibility = 'ready', opt_in = false, fail = false } = {}) {
  let cells = [], cursor = 0, focused = true, uid = 'owner-a';
  let data = { category: 'rides', period: 'month', membership: { opt_in, eligibility },
    entries: [{ rider_id: 'rider-a', display_name: 'A rider', avatar_url: null, count: 3, rank: 1 }],
    self: { count: 3, rank: opt_in ? 1 : null }, pending_verification: false };
  const calls = [], reads = [];
  const react = { useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], v => { cells[i] = v; }]; } };
  const ports = {
    react: { ...react, default: react }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View' },
    'expo-router': { useIsFocused: () => focused, router: { push: route => calls.push({ route }) } },
    '@tanstack/react-query': { useQueryClient: () => ({
      setQueriesData: (_filter, update) => { data = update(data); },
      invalidateQueries: async () => { calls.push({ invalidated: true }); },
    }) },
    '@workspace/api-client-react': {
      getGetLeaderboardQueryKey: params => ['/api/redline/leaderboard', ...(params ? [params] : [])],
      useGetLeaderboard: (params, options) => { reads.push({ params, options }); return { data, isLoading: false, isError: false, refetch: async () => calls.push({ refresh: true }) }; },
      useUpdateLeaderboardPreference: options => ({ isPending: false, mutateAsync: async args => {
        calls.push({ args, options }); if (fail) throw Error('Connection lost');
        return { opt_in: args.data.opt_in, eligibility };
      } }),
    },
    '@/lib/data': { useRedline: () => ({ uid, me: { id: 'rider-a' } }), errMsg: e => e.message },
    '@/components/ui': { Avatar: 'Avatar' },
    '@workspace/mototrack-ui/components/native/card': { Panel: 'Panel' },
    '@workspace/mototrack-ui/components/native/button': { Button: 'Button' },
    '@workspace/mototrack-ui/components/native/chip': { Chip: 'Chip' },
    '@workspace/mototrack-ui/components/native/alert': { Message: 'Message' },
    '@workspace/mototrack-ui/components/native/loading': { LoadingBlock: 'LoadingBlock' },
    '@workspace/mototrack-ui/components/native/typography': { Body: 'Body', Caps: 'Caps', Heading: 'Heading', Mono: 'Mono' },
    '@workspace/mototrack-ui/components/native/theme': { space: {}, s: {}, T: { label: { size: 14 } } },
    '@workspace/mototrack-ui/components/native/haptics': { success() {}, warn() {} },
  };
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: id => { if (!(id in ports)) throw Error('Unmocked ' + id); return ports[id]; } });
  const nodes = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const render = () => { cursor = 0; return exports.UsageLeaderboard(); };
  const get = id => nodes(render()).find(n => n.props?.testID === id);
  return { render, get, reads, calls, data: () => data, setFocus: v => { focused = v; }, setOwner: v => { uid = v; },
    open: () => get('leaderboard-open').props.onPress(), nodes };
}
test('the Profile spot starts compact and fetches only when open and focused', () => {
  const h = harness(); h.render(); assert.equal(h.reads.at(-1).options.query.enabled, false);
  assert.equal(h.get('leaderboard-consent'), undefined);
  h.open(); h.render(); assert.equal(h.reads.at(-1).options.query.enabled, true);
  h.setFocus(false); h.render(); assert.equal(h.reads.at(-1).options.query.enabled, false);
  assert.equal(h.reads.at(-1).options.query.refetchInterval, undefined);
  assert.equal(h.reads.at(-1).options.query.staleTime, 0, 'returning from Privacy must refresh age and consent immediately');
});
test('both categories and both periods are real query inputs scoped to the current account', () => {
  const h = harness(); h.open();
  h.get('leaderboard-events').props.onPress(); h.get('leaderboard-all').props.onPress(); h.render();
  const read = h.reads.at(-1);
  assert.equal(read.params.category, 'events'); assert.equal(read.params.period, 'all');
  assert.equal(read.options.query.queryKey.at(-1), 'owner-a');
  assert.equal(read.options.request.headers['X-Leaderboard-Account'], 'owner-a');
  h.setOwner('owner-b'); h.render(); assert.equal(h.reads.at(-1).options.query.queryKey.at(-1), 'owner-b');
});
test('join and leave persist account consent and remove the viewer from cached results on leave', async () => {
  const h = harness(); h.open();
  await h.get('leaderboard-consent').props.onPress();
  // onPress deliberately returns void; allow the async handler to settle.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls[0].args.data.opt_in, true);
  assert.equal(h.calls[0].options.request.headers['X-Leaderboard-Account'], 'owner-a');
  assert.equal(h.data().membership.opt_in, true);
  h.get('leaderboard-consent').props.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.data().membership.opt_in, false); assert.equal(h.data().self.rank, null);
  assert.equal(h.data().entries.length, 0); assert.ok(h.calls.some(c => c.invalidated));
});
test('failed consent changes keep the previous preference and show an actionable error', async () => {
  const h = harness({ fail: true }); h.open(); h.get('leaderboard-consent').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.data().membership.opt_in, false);
  assert.ok(h.nodes(h.render()).some(n => n.type === 'Message' && n.props.text === 'Connection lost'));
});
test('age eligibility links to Privacy without automatically joining', () => {
  const h = harness({ eligibility: 'age_required' }); h.open();
  assert.equal(h.get('leaderboard-consent'), undefined); h.get('leaderboard-age').props.onPress();
  assert.equal(h.calls[0].route, '/privacy');
  const minor = harness({ eligibility: 'adult_only' }); minor.open();
  assert.equal(minor.get('leaderboard-consent'), undefined);
});
test('clear rules explain minimums, real attendance, UTC periods and equal scoring', () => {
  const h = harness(); h.open(); h.get('leaderboard-rules').props.onPress();
  const content = JSON.stringify(h.render());
  assert.match(content, /0.5 mile/); assert.match(content, /5 mph average/);
  assert.match(content, /RSVP/); assert.match(content, /UTC calendar/); assert.match(content, /no paid score boosts/);
});
