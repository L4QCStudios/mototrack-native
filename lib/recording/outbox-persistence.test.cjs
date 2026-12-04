const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');

function load(file, ports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require(name) {
    if (name in ports) return ports[name];
    throw Error('Unexpected import: ' + name);
  } });
  return exports;
}
function open(file) {
  const database = new DatabaseSync(file);
  const adapter = {
    execSync: sql => database.exec(sql),
    runSync: (sql, ...args) => database.prepare(sql).run(...args),
    getFirstSync: (sql, ...args) => database.prepare(sql).get(...args),
    getAllSync: (sql, ...args) => database.prepare(sql).all(...args),
    withTransactionSync(fn) {
      database.exec('BEGIN');
      try { fn(); database.exec('COMMIT'); }
      catch (error) { database.exec('ROLLBACK'); throw error; }
    },
  };
  return { store: load('outbox-store.native.ts', { './repository.native': { recordingDatabase: () => adapter } }).uploadStore,
    close: () => database.close() };
}
test('native queued GPS survives closing and reopening SQLite; only confirmed sync removes its raw copy', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mototrack-outbox-'));
  const file = path.join(directory, 'rides.sqlite');
  const { RideOutbox } = load('outbox-model.ts');
  const owner = 'fixture-owner', key = 'original-recording';
  const payload = { idempotency_key: key, title: 'Saved fixture', route_points: [
    { lat: 40, lng: -105, t: Date.now() - 1000 + .375 },
  ] };
  let disk = open(file);
  let finishes = 0;
  const api = { begin: async () => 'fixture-upload', points: async () => {},
    finish: async (_, value) => { finishes++; assert.equal(value.idempotency_key, key); return { id: 'confirmed-ride' }; } };
  try {
    let outbox = new RideOutbox(disk.store, api); outbox.select(owner);
    await outbox.enqueue(owner, payload);
    // Simulate leaving the app before any network sync and reopening its database.
    disk.close(); disk = open(file);
    const restored = await disk.store.get(owner, key);
    assert.equal(restored.state, 'pending');
    assert.equal(JSON.stringify(restored.payload), JSON.stringify(payload));
    assert.equal((await disk.store.list('different-owner')).length, 0);
    // Duplicate saves must not replace the original GPS or create another row.
    outbox = new RideOutbox(disk.store, api); outbox.select(owner);
    await outbox.enqueue(owner, { ...payload, title: 'Must not replace original', route_points: [] });
    assert.equal((await disk.store.list(owner)).length, 1);
    assert.equal((await disk.store.get(owner, key)).title, 'Saved fixture');
    await outbox.flush();
    disk.close(); disk = open(file);
    const synced = await disk.store.get(owner, key);
    assert.equal(synced.state, 'synced');
    assert.equal(synced.remoteId, 'confirmed-ride');
    assert.equal(JSON.stringify(synced.payload), '{}');
    assert.equal(finishes, 1);
  } finally {
    disk.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
