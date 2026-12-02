const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const apiRequire = createRequire(path.resolve(root, '../api-server/package.json'));
function evaluate(source, fileName, ports = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(source, { fileName, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(code, { exports, Date, CommunityScreeningNotice: 'CommunityScreeningNotice', ...globals, require: name => {
    if (!(name in ports)) throw new Error('Unexpected category test import: ' + name);
    return ports[name];
  } }, { filename: fileName });
  return exports;
}
function load(relative, ports) {
  const file = path.resolve(root, relative);
  return evaluate(fs.readFileSync(file, 'utf8'), file, ports);
}
const client = load('lib/types.ts', {});
const server = load('../api-server/src/lib/redline-models.ts', { 'zod/v4': apiRequire('zod/v4') });
const model = load('lib/recording/model.ts', { '../types': client, '../ride-metrics': load('lib/ride-metrics.ts', {}) });
const fresh = ['Leisure', 'Scenic', 'Coffee / food', 'Errands', 'Group / social', 'Charity', 'Practice'];
const legacy = ['Commute', 'Twisties', 'Touring', 'Track day', 'Off-road', 'City cruise'];
test('client and backend agree on every new and historical category', () => {
  assert.deepEqual([...client.RIDE_TYPES], [...fresh, ...legacy]);
  assert.deepEqual([...client.RIDE_TYPES], [...server.RIDE_TYPES]);
  assert.equal(new Set(client.RIDE_TYPES).size, 13);
});
for (const category of [...fresh, ...legacy]) {
  test('ride and event validators preserve category: ' + category, () => {
    const ride = server.models.Ride.schema.parse({ title: 'Fixture', ride_date: '2027-06-01', ride_type: category });
    const event = server.models.Event.schema.parse({ title: 'Fixture', event_date: '2027-06-01', ride_type: category });
    assert.equal(ride.ride_type, category); assert.equal(event.ride_type, category);
    assert.equal(server.models.Ride.schema.partial().parse({ ride_type: category }).ride_type, category);
    assert.equal(server.models.Event.schema.partial().parse({ ride_type: category }).ride_type, category);
  });
}
test('unsupported categories still produce a category-specific validation failure', () => {
  for (const entity of ['Ride', 'Event']) {
    const result = server.models[entity].schema.partial().safeParse({ ride_type: 'Anything at all' });
    assert.equal(result.success, false);
    assert.equal(result.error.issues[0].path[0], 'ride_type');
    assert.match(result.error.issues[0].message, /Leisure/);
  }
});
test('only fresh recording defaults change; supplied historical details are not rewritten', () => {
  assert.equal(model.defaultDetails().type, 'Leisure');
  for (const category of legacy) {
    const details = { ...model.defaultDetails(), type: category };
    const draft = model.newDraft('fixture', 'fixture-id', 1, 'foreground', details);
    const restored = JSON.parse(JSON.stringify(draft));
    assert.equal(restored.details.type, category);
    assert.equal({ ...model.defaultDetails(), ...restored.details }.type, category);
    assert.equal(draft.savePayload, null);
  }
});
function nodeFrom(relative, predicate) {
  const file = path.resolve(root, relative);
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(node) {
    if (found) return;
    if (predicate(node, source)) { found = node; return; }
    ts.forEachChild(node, visit);
  }
  visit(source); assert.ok(found, 'Source expression must exist: ' + relative);
  return { file, text: found.getText(source) };
}
test('actual recording selector wraps all options and preserves selected historical values', () => {
  const { file, text } = nodeFrom('app/(tabs)/record.tsx', node => ts.isJsxElement(node) &&
    node.openingElement.tagName.getText() === 'View' && node.getText().startsWith('<View style={{ flexDirection:') &&
    node.getText().includes('RIDE_TYPES.map'));
  const jsx = (type, props) => ({ type, props });
  const { render } = evaluate('export const render = (type, setType, detailsLocked) => (' + text + ');', file,
    { 'react/jsx-runtime': { jsx, jsxs: jsx } }, { RIDE_TYPES: client.RIDE_TYPES, View: 'View', Chip: 'Chip', space: {} });
  for (const selected of [...fresh, ...legacy]) {
    const picked = [], tree = render(selected, value => picked.push(value), false);
    assert.equal(tree.props.style.flexWrap, 'wrap');
    assert.deepEqual(Array.from(tree.props.children, n => n.props.label), [...client.RIDE_TYPES]);
    assert.equal(tree.props.children.find(n => n.props.active).props.label, selected);
    tree.props.children.find(n => n.props.label === selected).props.onPress();
    assert.deepEqual(picked, [selected]);
  }
  assert.ok(render('Leisure', () => {}, true).props.children.every(n => n.props.disabled));
});
test('actual statistics view retains all server category labels without a whitelist', () => {
  const { file, text } = nodeFrom('app/stats.tsx', node => ts.isVariableDeclaration(node) && node.name.getText() === 'types');
  const expression = text.slice(text.indexOf('=') + 1);
  const { readTypes } = evaluate('export const readTypes = period => (' + expression + ');', file);
  const ride_types = [...fresh, ...legacy].map(ride_type => ({ ride_type, distance_mi: 3 }));
  const grouped = Object.fromEntries(readTypes({ ride_types }).map(row => [row.ride_type, row.distance_mi]));
  assert.equal(Object.keys(grouped).length, 13);
  for (const category of [...fresh, ...legacy]) assert.equal(grouped[category], 3);
});
