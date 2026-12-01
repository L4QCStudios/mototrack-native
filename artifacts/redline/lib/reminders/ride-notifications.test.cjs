const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadFunction(file, name, pushes) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert(fn, `${name} must remain available for route checks`);
  const output = ts.transpileModule(fn.getText(source) + `\nexports.run=${name};`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, router: { push: value => pushes.push(JSON.parse(JSON.stringify(value))) } });
  return exports.run;
}

test('Activity and native push taps open the same ride without accepting unrelated routes', () => {
  const pushes = [];
  const target = loadFunction(path.resolve(__dirname, '../../components/social.tsx'), 'notifTarget', pushes);
  const open = loadFunction(path.join(__dirname, 'provider.tsx'), 'openSocial', pushes);
  for (const kind of ['ride_cheer', 'ride_comment']) {
    target({ kind, target_id: 'fixture-ride' })();
    open({ kind, route: '/rides/fixture-ride' });
  }
  assert.equal(pushes.length, 4);
  for (const push of pushes) assert.deepEqual(push, {
    pathname: '/rides/[rideId]', params: { rideId: 'fixture-ride' },
  });
  for (const route of ['/rides/fixture?owner=other', '/rides/../private', 'https://example.invalid/rides/fixture', '/riders/fixture-ride'])
    open({ kind: 'ride_comment', route });
  open({ kind: 'follow', route: '/rides/fixture-ride' });
  assert.equal(pushes.length, 4);
  assert.equal(target({ kind: 'ride_cheer', target_id: null }), null);
});
