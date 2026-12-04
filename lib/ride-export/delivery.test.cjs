const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const image = { png_base64: PNG, filename: 'MotoTrack-strip.png', mime_type: 'image/png', width: 1, height: 1, route_included: false };
function harness({ os = 'ios', version = 26, permission = { granted: true, canAskAgain: true }, request, writeError, available = true } = {}) {
  const calls = [], modules = {}, files = [], timers = [];
  let active = true;
  class File {
    constructor(dir, name) { this.name = name; this.uri = `${dir.uri}/${name}`; files.push(this); }
    create() { calls.push(['create', this.uri]); }
    async write(bytes) { calls.push(['write', Buffer.from(bytes)]); if (writeError) throw Error('Disk full'); }
    async delete() { calls.push(['delete', this.uri]); }
  }
  class Directory {
    constructor(parent, name) { this.uri = parent.uri + '/' + name; }
    create() { calls.push(['directory']); }
    list() { return []; }
  }
  const ports = {
    'react-native': { Platform: { OS: os, Version: version } },
    'expo-file-system': { File, Directory, Paths: { cache: { uri: 'file://private-cache' } } },
    'expo-media-library': {
      getPermissionsAsync: async (...args) => { calls.push(['permission-get', ...args]); return permission; },
      requestPermissionsAsync: async (...args) => { calls.push(['permission-request', ...args]); return request ? request() : { granted: true, canAskAgain: true }; },
      Asset: { create: async uri => { calls.push(['photos', uri]); return {}; } },
    },
    'expo-sharing': { isAvailableAsync: async () => available, shareAsync: async (...args) => { calls.push(['share', ...args]); } },
  };
  const link = { click: () => calls.push(['download']), remove: () => calls.push(['link-remove']) };
  const load = file => {
    if (modules[file]) return modules[file];
    const exports = {}; modules[file] = exports;
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    vm.runInNewContext(code, { exports, Uint8Array, DataView, atob, Blob,
      URL: { createObjectURL: blob => { calls.push(['blob', blob]); return 'blob:png'; }, revokeObjectURL: () => calls.push(['revoke']) },
      document: { createElement: () => link, body: { appendChild: () => {} } },
      setTimeout: fn => { timers.push(fn); },
      require: id => id.startsWith('.') ? load(path.resolve(path.dirname(file), id + '.ts')) : ports[id] ?? (() => { throw Error(id); })(),
    });
    return exports;
  };
  const mod = load(path.join(__dirname, 'delivery.ts'));
  const guard = () => { if (!active) throw Error('Account changed'); };
  const generate = async () => { calls.push(['generate']); return image; };
  return { mod, calls, files, link, timers, stop: () => { active = false; }, run: (target = 'photos', source = generate) => mod.deliverRideOverlay(target, source, guard) };
}
test('iOS saves the original PNG after Add Only permission and a completed file write', async () => {
  const h = harness({ permission: { granted: false, canAskAgain: true } });
  assert.equal(await h.run(), 'saved');
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.find(x => x[0] === 'permission-request').slice(1))), [true, ['photo']]);
  const order = h.calls.map(x => x[0]);
  assert.ok(order.indexOf('write') < order.indexOf('photos')); assert.ok(order.indexOf('photos') < order.indexOf('delete'));
  assert.deepEqual(h.calls.find(x => x[0] === 'write')[1], Buffer.from(PNG, 'base64'));
  assert.match(h.calls.find(x => x[0] === 'photos')[1], /\.png$/);
});
test('modern Android saves only its own PNG without requesting photo-library access', async () => {
  const h = harness({ os: 'android', version: 35 });
  assert.equal(await h.run(), 'saved');
  assert.ok(!h.calls.some(x => x[0].startsWith('permission')));
  assert.ok(h.calls.some(x => x[0] === 'photos'));
});
test('older Android requests write-only permission before saving', async () => {
  const h = harness({ os: 'android', version: 28, permission: { granted: false, canAskAgain: true } });
  assert.equal(await h.run(), 'saved');
  assert.equal(h.calls.find(x => x[0] === 'permission-request')[1], true);
});
test('permanent denial never renders or saves and identifies the Settings path', async () => {
  const h = harness({ permission: { granted: false, canAskAgain: false } });
  await assert.rejects(h.run(), e => e instanceof h.mod.ExportPhotoPermissionError && e.canAskAgain === false);
  assert.ok(!h.calls.some(x => ['generate', 'photos', 'create', 'permission-request'].includes(x[0])));
});
test('sharing uses PNG MIME and Apple UTI, preserves the source URI for receiving editors, and never claims delivery', async () => {
  const h = harness(); assert.equal(await h.run('share'), 'share-sheet-closed');
  const share = h.calls.find(x => x[0] === 'share');
  assert.equal(share[2].mimeType, 'image/png'); assert.equal(share[2].UTI, 'public.png');
  assert.ok(!h.calls.some(x => ['photos', 'delete', 'permission-get'].includes(x[0])));
});
test('unavailable sharing does not create a file or waste a render request', async () => {
  const h = harness({ available: false }); await assert.rejects(h.run('share'), /unavailable/);
  assert.ok(!h.calls.some(x => x[0] === 'generate'));
});
test('file write failure never claims Photos success', async () => {
  const h = harness({ writeError: true }); await assert.rejects(h.run(), /Disk full/);
  assert.ok(!h.calls.some(x => x[0] === 'photos')); assert.ok(h.calls.some(x => x[0] === 'delete'));
});
test('an account switch during rendering prevents file creation or saving', async () => {
  const h = harness(); await assert.rejects(h.run('photos', async () => { h.stop(); return image; }), /Account changed/);
  assert.ok(!h.calls.some(x => ['create', 'photos'].includes(x[0])));
});
test('web downloads an actual PNG blob and never imports native photo permissions', async () => {
  const h = harness({ os: 'web' }); assert.equal(await h.run('share'), 'download-started');
  const blob = h.calls.find(x => x[0] === 'blob')[1];
  assert.equal(blob.type, 'image/png'); assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from(PNG, 'base64'));
  assert.equal(h.link.download, image.filename); assert.ok(!h.calls.some(x => x[0] === 'photos'));
});
test('corrupt, misnamed, mismatched and non-PNG payloads are rejected before device saving', () => {
  const { mod } = harness();
  for (const bad of [{ ...image, png_base64: 'AAAA' }, { ...image, mime_type: 'image/jpeg' }, { ...image, filename: '../x.png' }, { ...image, width: 9 }])
    assert.throws(() => mod.pngBytes(bad));
});
