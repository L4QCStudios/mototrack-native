const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function harness(items = []) {
  const calls = [], exports = {};
  const filename = path.join(__dirname, 'crew.ts');
  const text = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(text, { exports, require(name) {
    assert.equal(name, '@workspace/api-client-react');
    return { async listRedlineEntities(entity, params, options) { calls.push({ entity, params, options }); return { items }; } };
  } }, { filename });
  return { ...exports, calls };
}
const peer = { id: 'peer-profile', created_by_id: 'peer', display_name: 'Synthetic peer' }; // Code intentionally absent.
const state = { uid: 'viewer', me: { display_name: 'Synthetic viewer' }, riders: [], relation: () => null };
test('code lookup queries the server even when bootstrap redacts every other rider code', async () => {
  const h = harness([peer]), controller = new AbortController();
  const target = await h.findByCode(state, '  rdl-ab12  ', controller.signal);
  assert.equal(target.id, peer.id);
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].entity, 'Rider');
  assert.equal(JSON.parse(h.calls[0].params.query).friend_code, 'RDL-AB12');
  assert.equal(h.calls[0].params.limit, 2); assert.equal(h.calls[0].options.signal, controller.signal);
  const writes = [];
  assert.equal((await h.sendCrewRequest(state, async (...args) => writes.push(args), target)).ok, true);
  assert.equal(writes[0][1].recipient_id, 'peer');
  assert.equal(writes[0][1].status, 'pending');
});
test('unknown, ambiguous, signed-out and empty code lookups never create a crew request', async () => {
  for (const items of [[], [peer, { ...peer, id: 'collision' }]]) {
    const h = harness(items), target = await h.findByCode(state, 'RDL-XXXX');
    assert.equal(target, null);
    assert.equal((await h.sendCrewRequest(state, () => { throw new Error('Unexpected write'); }, target)).ok, false);
  }
  const h = harness([peer]);
  assert.equal(await h.findByCode({ uid: null }, 'RDL-AB12'), null);
  assert.equal(await h.findByCode(state, '  '), null);
  assert.equal(await h.findByCode(state, 'A'.repeat(129)), null);
  assert.equal(h.calls.length, 0);
});
