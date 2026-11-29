const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const fixture = { lat: 41.000008, lng: -111.908892, label: 'Meeting area', timezone: 'America/Denver' };
const find = (node, predicate) => {
  if (!node) return;
  if (Array.isArray(node)) { for (const child of node) { const found = find(child, predicate); if (found) return found; } }
  else return predicate(node) ? node : find(node.props?.children, predicate);
};
function harness(initial = null) {
  let cursor = 0, tree, value = initial, resolver = null, owner = 'fixture-owner';
  const cells = [], effects = [], requests = [], selections = [], centers = [];
  const cell = initial => {
    const at = cursor++;
    if (!(at in cells)) cells[at] = typeof initial === 'function' ? initial() : initial;
    return [cells[at], next => { cells[at] = typeof next === 'function' ? next(cells[at]) : next; }];
  };
  const react = { useState: cell, useRef: initial => cell({ current: initial })[0],
    useEffect(fn, deps) {
      const [previous, set] = cell(null);
      if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i])))
        effects.push(() => { previous?.cleanup?.(); set({ deps, cleanup: fn() }); });
    } };
  const ports = {
    react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { View: 'View', Platform: { OS: 'web' }, Linking: {} },
    '@/lib/data': { useRedline: () => ({ uid: owner }) },
    '@/lib/localization/runtime': { numberInput: Number },
    '@/lib/event-location': { currentEventArea: async (ask, uid) => { centers.push({ ask, uid }); return fixture; } },
    './EventAreaField': { EventAreaField: 'EventAreaField' }, './event-meeting-map': { EventMeetingMap: 'Map' },
    '@workspace/api-client-react': { getEventAreas: async point => {
      requests.push(JSON.parse(JSON.stringify(point)));
      return resolver ? resolver() : { items: [{ ...fixture, ...point }] };
    } },
    '@workspace/mototrack-ui/components/native/button': { Button: 'Button' },
    '@workspace/mototrack-ui/components/native/input': { Field: 'Field' },
    '@workspace/mototrack-ui/components/native/typography': { Body: 'Body', Caps: 'Caps', Mono: 'Mono' },
    '@workspace/mototrack-ui/components/native/alert': { Message: 'Message' },
    '@workspace/mototrack-ui/components/native/theme': { space: {} },
  };
  const filename = path.join(__dirname, 'EventMeetingPointField.tsx');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
  { exports, Number, String, Math, Error, AbortSignal, require(name) { assert.ok(name in ports, name); return ports[name]; } });
  const h = { requests, selections, centers,
    render() {
      cursor = 0;
      tree = exports.EventMeetingPointField({ value, onPendingChange: () => { value = null; },
        onSelect: area => { value = area; selections.push(area); } });
      while (effects.length) effects.shift()();
      return tree;
    },
    node(id) { return find(tree, node => node.props?.testID === id); },
    async settle() { for (let i = 0; i < 10; i++) { await Promise.resolve(); h.render(); } },
    edit(lat, lng) {
      // Both text events precede a render, as can happen with native input.
      h.node('meeting-point-lat').props.onChangeText(lat);
      h.node('meeting-point-lng').props.onChangeText(lng); h.render();
    },
    async confirm() { h.node('meeting-point-confirm').props.onPress(); await h.settle(); },
    get value() { return value; }, get tree() { return tree; },
    fail() { resolver = async () => { throw new Error('Area lookup unavailable'); }; },
    wait(promise) { resolver = () => promise; },
    switchOwner() { owner = 'other-owner'; h.render(); },
  };
  h.render(); return h;
}
test('centering near the phone does not silently confirm its approximate area', async () => {
  const h = harness(); await h.settle();
  assert.equal(h.centers[0].ask, false);
  assert.equal(h.value, null); assert.equal(h.node('meeting-point-confirm').props.disabled, true);
  assert.ok(find(h.tree, node => node.type === 'Map'));
});
test('a precise map tap is confirmed at full precision with its matching timezone', async () => {
  const h = harness(); await h.settle();
  find(h.tree, node => node.type === 'Map').props.onPick({ lat: fixture.lat, lng: fixture.lng });
  h.render(); assert.equal(h.value, null);
  await h.confirm();
  assert.deepEqual(h.requests, [{ lat: fixture.lat, lng: fixture.lng }]);
  assert.equal(h.value.timezone, fixture.timezone);
});
test('edited coordinates invalidate a confirmed point and preserve same-frame text edits', async () => {
  const h = harness(fixture);
  h.edit('39.73923', '-104.99025');
  assert.equal(h.value, null);
  await h.confirm();
  assert.deepEqual(h.requests[0], { lat: 39.73923, lng: -104.99025 });
  h.edit('invalid', '-104'); assert.equal(h.value, null);
  assert.equal(h.node('meeting-point-confirm').props.disabled, true);
  assert.equal(find(h.tree, node => node.type === 'Map').props.point, null);
});
test('failed area lookup keeps the draft unconfirmed and allows retry', async () => {
  const h = harness(fixture); h.edit('40.7', '-111.9'); h.fail(); await h.confirm();
  assert.equal(h.value, null); assert.equal(h.selections.length, 0);
  assert.match(find(h.tree, node => node.type === 'Message').props.text, /unavailable/);
  assert.equal(h.node('meeting-point-confirm').props.disabled, false);
});
test('a confirmation finishing after the account changes cannot publish the old selection', async () => {
  const h = harness(fixture); let finish;
  h.wait(new Promise(resolve => { finish = resolve; })); h.edit('40.7', '-111.9');
  h.node('meeting-point-confirm').props.onPress();
  await h.settle(); h.switchOwner(); finish({ items: [fixture] }); await h.settle();
  assert.equal(h.selections.length, 0);
});
