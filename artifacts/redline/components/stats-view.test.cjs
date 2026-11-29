const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const jsx = (type, props) => ({ type, props });
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : ['2026-08-15T00:00:00Z'])); }
}
function load(file, ports) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, Date: FixedDate, require(name) {
    if (!(name in ports)) throw Error(name);
    return ports[name];
  } });
  return exports;
}
test('stats switches the actual screen totals, breakdowns and chart labels between months and seasons', () => {
  const state = [], calls = [];
  let cursor = 0;
  const ui = new Proxy({}, { get: (_, key) => key });
  const rides = [
    { id:'a', created_by_id:'owner', ride_date:'2026-06-03', distance_mi:20, duration_min:30, avg_speed_mph:40, ride_type:'Touring', title:'June ride' },
    { id:'b', created_by_id:'owner', ride_date:'2026-08-03', distance_mi:30, duration_min:40, avg_speed_mph:45, ride_type:'Cruise', title:'August ride' },
    { id:'c', created_by_id:'other', ride_date:'2026-08-04', distance_mi:9999 },
  ];
  const ports = {
    react: { useState(initial) { const i=cursor++; if(!(i in state)) state[i]=initial; return [state[i], value=>{state[i]=typeof value==='function'?value(state[i]):value;}]; } },
    'react/jsx-runtime': { jsx, jsxs:jsx },
    'react-native': { View:'View', Text:'Text', ScrollView:'ScrollView' },
    'expo-router': { router:{ navigate(){} } },
    '@/components/ui': { ...ui, ScreenTop:'ScreenTop', SignInCTA:'SignInCTA', ErrorState:'ErrorState', content:{} },
    '@/lib/data': { useRedline:()=>({ uid:'owner', isLoading:false, isError:false, get myRides(){throw Error('Stats must not use the capped public feed');} }) },
    '@/lib/localization/runtime': { useLocaleSnapshot:()=>({ units:'imperial', locale:'en-US' }), convertDisplayMeasurement:value=>value, tr:value=>value },
    '@/lib/geo': load(path.resolve(__dirname,'../lib/geo.ts'), { 'react-native': { Platform: { OS: 'web' } } }),
    '@/lib/stat-periods': load(path.resolve(__dirname,'../lib/stat-periods.ts'),{}),
    '@/lib/ride-metrics': load(path.resolve(__dirname,'../lib/ride-metrics.ts'),{}),
    '@workspace/api-client-react': { useListRedlineEntities(...args){calls.push(args);return { data:{items:rides,has_more:false},isLoading:false,isError:false };} },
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
  assert.equal(JSON.parse(calls[0][1].query).created_by_id,'owner');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Distance').props.value,'30.0');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Avg').props.value,'45.0');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Time').props.value,'40:00');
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
  rides.splice(0, rides.length, { ...rides[1], distance_mi:0.32647, duration_min:1.45, title:'Short ride' });
  tree=render();
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Distance').props.value,'0.3');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Time').props.value,'1:27');
  assert.equal(tree.find(n=>n.type==='StatBlock'&&n.props.label==='Avg').props.value,'13.5');
  assert.ok(tree.some(n=>n.type==='Text'&&n.props.children==='0.3'), 'Chart keeps sub-mile distance labels');
  assert.ok(tree.some(n=>n.type==='Mono'&&n.props.children==='0.3'), 'Overall total keeps tenths of a mile');
});
