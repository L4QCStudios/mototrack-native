// Production-transform render check: real i18n Babel plugin + Metro import/export visitor.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const babel = require('@babel/core');
const metro = require(require.resolve('metro-transform-plugins', { paths: [require.resolve('expo/metro-config')] }));
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'components/official-event.tsx');
const source = babel.transformSync(fs.readFileSync(file, 'utf8'), {
  filename: file, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] },
  plugins: [require('../scripts/i18n-plugin.cjs'), [metro.importExportPlugin, { importDefault: '_importDefault', importAll: '_importAll' }]],
}).code;
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const types = (() => { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'lib/types.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports }); return exports; })();
function load() {
  const jsx = (type, props) => ({ type, props });
  const ports = {
    react: { useState: v => [v, () => {}] }, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { Text: 'Text', View: 'View' },
    '@workspace/mototrack-ui/components/native/chip': { Chip: 'Chip' }, '@workspace/mototrack-ui/components/native/logo': { Logo: 'Logo' },
    '@workspace/mototrack-ui/components/native/theme': { C: { orange: 'orange' }, s: {}, space: {} }, '@/lib/types': types,
    '@/lib/localization/runtime': { tr: (m, p = {}) => m.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? '')), useLocaleSnapshot: () => ({ units: 'metric' }),
      convertDisplayMeasurement: v => v, displayMeasurementUnit: v => v },
  };
  const dependency = name => { if (!(name in ports)) throw new Error('Unexpected dependency: ' + name); return ports[name]; };
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: dependency, _importAll: dependency, _importDefault: n => dependency(n).default ?? dependency(n) });
  return exports;
}
const flat = node => !node || typeof node !== 'object' ? [node] : Array.isArray(node) ? node.flatMap(flat) : [node, ...flat(node.props?.children)];
const text = node => flat(node).filter(x => typeof x === 'string' || typeof x === 'number').join('');
const official = { id: 'o', title: 'Meetup', is_official: true, organizer_id: 'mototrack-official', organizer_name: 'MotoTrack', created_by_id: 'mototrack-official', can_manage: false };
const ui = load();
test('host line is extracted as whole translatable templates, never English fragments', () => {
  for (const key of ['{p0} · Hosted by MotoTrack', '{p0} · hosted by {p1}', '{p0} · hosted by a rider', 'Official MotoTrack event']) assert.ok(source.includes(JSON.stringify(key).slice(1, -1).replace('·', '\\xB7')) || source.includes(key), key);
  assert.equal(/"hosted by "/.test(source), false);
});
test('official cards get the orange role border; ordinary cards are untouched', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ui.officialPanelStyle(official))), { borderColor: 'orange' });
  assert.equal(ui.officialPanelStyle({ organizer_name: 'MotoTrack', organizer_id: 'u1' }), null);
});
test('badge wraps and lets a long translated chip shrink on phone widths', () => {
  const root = ui.OfficialEventBadge({ event: official });
  assert.equal(root.props.style.flexWrap, 'wrap');
  assert.ok(flat(root).some(n => n?.type === 'View' && n.props.style?.flexShrink === 1));
});
test('official events show the DS mark, official label and MotoTrack attribution', () => {
  const badge = flat(ui.OfficialEventBadge({ event: official }));
  assert.ok(badge.some(n => n?.type === 'Logo' && n.props.label === 'MotoTrack'));
  assert.ok(badge.some(n => n?.type === 'Chip' && n.props.label === 'Official MotoTrack event'));
  const host = ui.EventHostLine({ event: official, prefix: 'Leisure' });
  assert.match(text(host), /Hosted by MotoTrack/);
  assert.equal(flat(host).some(n => n?.props?.onPress), false);
});
test('a rider named MotoTrack is never brand-verified', () => {
  const spoof = { id: 's', title: 'x', organizer_name: 'MotoTrack', organizer_id: 'u1', created_by_id: 'u1' };
  assert.equal(ui.OfficialEventBadge({ event: spoof }), null);
  assert.equal(ui.OfficialEventBadge({ event: { ...spoof, is_official: true } }), null);
  assert.match(text(ui.EventHostLine({ event: spoof, prefix: 'Leisure' })), /hosted by MotoTrack/);
});
test('official management follows server can_manage, rider events follow creator', () => {
  assert.equal(ui.canManageEvent(official, 'mototrack-official'), false);
  assert.equal(ui.canManageEvent({ ...official, can_manage: true }, 'owner'), true);
  assert.equal(ui.canManageEvent({ created_by_id: 'u1' }, 'u1'), true);
  assert.equal(ui.canManageEvent({ created_by_id: 'u1' }, 'u2'), false);
});
