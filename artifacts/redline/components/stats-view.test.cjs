const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const babel = require('@babel/core');
const i18nPlugin = require('../scripts/i18n-plugin.cjs');
const jsx = (type, props) => ({ type, props });
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : ['2026-08-15T00:00:00Z'])); }
}
function load(file, ports) {
  const exports = {};
  const source = file.endsWith('.tsx') ? babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] }, plugins: [i18nPlugin],
  }).code : fs.readFileSync(file, 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, Date: FixedDate, require(name) {
    if (!(name in ports)) throw Error(name);
    return ports[name];
  } });
  return exports;
}
test('stats switches the actual screen totals, breakdowns and chart labels between months and seasons', () => {
  const state = [], calls = [];
  let cursor = 0, owner = 'owner', failed = false, loading = false, refetches = 0;
  const ui = new Proxy({}, { get: (_, key) => key });
  const summary = { owner_id: 'owner', ride_count: 1205, distance_mi: 50,
    months: [
      { key: '2026-08', ride_count: 1204, distance_mi: 30, duration_min: 40, average_mph: 45,
        longest: { title: 'August ride', distance_mi: 30 }, ride_types: [{ ride_type: 'Leisure', distance_mi: 30 }] },
      { key: '2026-06', ride_count: 1, distance_mi: 20, duration_min: 30, average_mph: 40,
        longest: { title: 'June ride', distance_mi: 20 }, ride_types: [{ ride_type: 'Touring', distance_mi: 20 }] },
    ],
    seasons: [{ key: '2026-06', ride_count: 1205, distance_mi: 50, duration_min: 70, average_mph: 50*60/70,
      longest: { title: 'August ride', distance_mi: 30 },
      ride_types: [{ ride_type: 'Leisure', distance_mi: 30 }, { ride_type: 'Touring', distance_mi: 20 }] }],
  };
  const ports = {
    react: { useCallback: fn=>fn, useState(initial) { const i=cursor++; if(!(i in state)) state[i]=initial; return [state[i], value=>{state[i]=typeof value==='function'?value(state[i]):value;}]; } },
    'react/jsx-runtime': { jsx, jsxs:jsx },
    'react-native': { View:'View', Text:'Text', ScrollView:'ScrollView' },
    'expo-router': { router:{ navigate(){} }, useFocusEffect: fn=>fn() },
    '@/components/ui': { ...ui, ScreenTop:'ScreenTop', SignInCTA:'SignInCTA', ErrorState:'ErrorState', content:{} },
    '@/lib/data': { useRedline:()=>({ uid:owner, isLoading:false, isError:false, get myRides(){throw Error('Stats must not use the capped public feed');} }) },
    '@/lib/localization/runtime': { trCount:(key,n)=>`${n} ${n===1?key.replace(/s$/,''):key}`, useLocaleSnapshot:()=>({ units:'imperial', locale:'en-US' }), convertDisplayMeasurement:value=>value, displayMeasurementUnit:value=>value, tr:value=>{assert.equal(typeof value,'string');return value;} },
    '@/lib/geo': load(path.resolve(__dirname,'../lib/geo.ts'), { 'react-native': { Platform: { OS: 'web' } } }),
    '@/lib/stat-periods': load(path.resolve(__dirname,'../lib/stat-periods.ts'),{}),
    '@/lib/ride-metrics': load(path.resolve(__dirname,'../lib/ride-metrics.ts'),{}),
    '@workspace/api-client-react': {
      getGetPersonalStatsQueryKey: ()=>['/api/redline/stats'],
      useGetPersonalStats(options){calls.push(options);return { data:summary,isLoading:loading,isError:failed, refetch: ()=>{refetches++;} };},
    },
    '@workspace/mototrack-ui/components/native/theme': { C:{},M:{mapHeight:200,touch:48},radii:{},s:{},space:{},T:{h3:{size:18}} },
  };
  for(const name of ['button','card','chip','empty-state','layout','loading','typography']) ports['@workspace/mototrack-ui/components/native/'+name]=ui;
  const screen=load(path.resolve(__dirname,'../app/stats.tsx'),ports).default;
  function nodes(node) {
    if(!node || typeof node!=='object') return [];
    if(Array.isArray(node)) return node.flatMap(nodes);
    return [node,...nodes(node.props?.children)];
  }
  const render=()=>{cursor=0;return nodes(screen());};
  let tree=render();
  assert.deepEqual(Array.from(calls[0].query.queryKey), ['/api/redline/stats', 'owner']);
  assert.equal(refetches, 1, 'Entering stats refreshes committed history');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Distance').props.value,'30.0');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Avg').props.value,'45.0');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Time').props.value,'40:00');
  assert.ok(tree.some(n=>n.type==='Caps'&&n.props.children==='1204 rides'));
  tree.find(n=>n.props?.testID==='stats-season').props.onPress();
  tree=render();
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Distance').props.value,'50.0');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Avg').props.value,'42.9');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Time').props.value,'1:10:00');
  assert.ok(tree.some(n=>n.type==='Heading'&&n.props.children==='Summer 2026'));
  assert.ok(tree.some(n=>n.type==='Caps'&&n.props.children==='Recent Seasons'));
  tree.find(n=>n.props?.testID==='stats-month').props.onPress();
  tree=render();
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Distance').props.value,'30.0');
  summary.months[0] = { ...summary.months[0], distance_mi:0.32647, duration_min:1.45, average_mph:0.32647*60/1.45 };
  summary.distance_mi = 0.32647;
  tree=render();
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Distance').props.value,'0.3');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Time').props.value,'1:27');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Avg').props.value,'13.5');
  assert.ok(tree.some(n=>n.type==='Text'&&n.props.children==='0.3'), 'Chart keeps sub-mile distance labels');
  assert.ok(tree.some(n=>n.type==='Mono'&&n.props.children==='0.3'), 'Overall total keeps tenths of a mile');
  owner = 'different-account';
  tree=render();
  assert.equal(calls.at(-1).query.queryKey[1], owner);
  assert.ok(!tree.some(n=>n.type==='StatBlock'), 'A late response from the old owner stays hidden');
  owner = 'owner'; failed = true;
  assert.ok(render().some(n=>n.type==='ErrorState'));
  failed = false; loading = true;
  assert.ok(render().some(n=>n.type==='LoadingBlock'));
  loading = false; summary.ride_count = 0;
  assert.ok(render().some(n=>n.type==='EmptyState'));
  owner = null;
  assert.ok(render().some(n=>n.type==='SignInCTA'));
  assert.equal(calls.at(-1).query.enabled, false);
});
