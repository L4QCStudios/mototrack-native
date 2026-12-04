const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const babel = require('@babel/core');
const i18nPlugin = require('../scripts/i18n-plugin.cjs');
const root = path.resolve(__dirname, '..');
const jsx = (type, props) => ({ type, props });
function load(relative, ports) {
  const filename = path.join(root, relative);
  let source = fs.readFileSync(filename, 'utf8');
  if (relative.endsWith('.tsx')) source = babel.transformSync(source, {
    filename, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [i18nPlugin],
  }).code;
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require(name) {
    if (!(name in ports)) throw Error('Missing test port: ' + name);
    return ports[name];
  } });
  return exports;
}
const metrics = load('lib/ride-metrics.ts', {});
const confidence = load('lib/recording/peak-confidence.ts', { '../ride-metrics': metrics });
const nodes = node => Array.isArray(node) ? node.flatMap(nodes)
  : node && typeof node === 'object' ? [node, ...nodes(node.props?.children)] : [];

test('compiled saved-ride screen shows confidence next to the unchanged top speed and average definition', () => {
  let ride = { id: 'fixture', created_by_id: 'owner', title: 'Fixture', ride_date: '2026-11-30',
    max_speed_mph: metrics.mphFromMps(80), duration_min: 2, avg_speed_mph: 20,
    route_points: [20, 80, 20].map((speed, i) => ({ lat: 0, lng: 0, t: i * 2000, speed, accuracy: 5 })) };
  const ui = new Proxy({}, { get: (_, name) => name });
  const ports = {
    react: { useState: value => [value, () => {}] },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView' },
    '@expo/vector-icons': { Feather: 'Feather' },
    'expo-router': { router: {}, useLocalSearchParams: () => ({ rideId: 'fixture' }) },
    '@/lib/api-client-react': { useGetRedlineEntity: () => ({ data: ride, isLoading: false }) },
    '@/lib/data': { useRedline: () => ({ uid: 'owner', rides: [], kudosByRide: new Map() }),
      useWrite: () => ({}), viewerEntityKey: () => [] },
    '@/lib/usage': { useUsage: () => ({}) },
    '@/lib/geo': { fmtNum: String, isDemo: () => false, longDate: String },
    '@/lib/ride-metrics': metrics,
    '@/lib/ride-read': { rideReadDenied: () => false, retryRideRead: () => false },
    '@/lib/recording/peak-confidence': confidence,
    '@/components/rides': { ...ui, useCheer: () => ({}) },
    '@/components/social': { ...ui, ridePoints: () => [] },
    '@/lib/localization/runtime': { useLocaleSnapshot: () => ({ locale: 'en-US', units: 'imperial' }),
      convertDisplayMeasurement: value => value, displayMeasurementUnit: value => value,
      tr: value => { assert.equal(typeof value, 'string'); return value; } },
    '@/lib/mototrack-ui/src/components/native/theme': { C: {}, M: {}, T: { label: {} }, s: {}, space: {} },
  };
  for (const name of ['media', 'ride-map', 'RideExportSheet', 'RideSharePreview', 'ui', 'content-review', 'community']) ports['@/components/' + name] = ui;
  for (const name of ['button', 'card', 'chip', 'empty-state', 'haptics', 'loading', 'route-preview', 'typography'])
    ports['@/lib/mototrack-ui/src/components/native/' + name] = ui;
  const Screen = load('app/rides/[rideId].tsx', ports).default;
  const render = () => nodes(Screen());
  const notice = tree => tree.find(n => n.props?.testID === 'peak-speed-confidence');
  let tree = render();
  assert.match(notice(tree).props.children.props.children, /no nearby supporting/);
  assert.equal(tree.find(n => n.type === 'StatBlock' && n.props.label === 'Top').props.value, '179.0');
  assert.equal(tree.find(n => n.type === 'StatBlock' && n.props.label === 'Avg').props.value, '20.0');
  assert.ok(tree.some(n => n.type === 'Text' && /Average speed uses this recording time/.test(n.props.children)));
  ride = { ...ride, route_points: ride.route_points.map(p => ({ ...p, accuracy: 40 })) };
  assert.match(notice(render()).props.children.props.children, /location accuracy/);
  ride = { ...ride, route_points: [] };
  assert.match(notice(render()).props.children.props.children, /confidence unavailable/);
  ride = { ...ride, max_speed_mph: 0, route_points: [{ lat: 0, lng: 0, t: 0, accuracy: 5, speed: 0 }] };
  assert.equal(notice(render()), undefined);
  ride = { ...ride, max_speed_mph: undefined };
  tree = render();
  assert.equal(notice(tree), undefined);
  assert.ok(tree.some(n => n.type === 'Body' && /no GPS speed reading was saved/.test(n.props.children)));
});
