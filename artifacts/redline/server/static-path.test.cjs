const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { once } = require('node:events');
const { staticFile } = require('./static-path.cjs');
const { createStaticServer } = require('./serve.js');

test('static paths reject traversal and symlink escapes without denying valid encoded asset names', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mototrack-static-')), inside = path.join(root, 'public'), outside = path.join(root, 'public-other');
  try {
    await fs.mkdir(inside); await fs.mkdir(outside); await fs.writeFile(path.join(outside, 'private.txt'), 'do-not-serve');
    await fs.writeFile(path.join(inside, 'ride image.png'), 'image'); await fs.symlink(outside, path.join(inside, 'linked'));
    assert.equal(staticFile(inside, '/ride%20image.png').status, 200);
    assert.equal(staticFile(inside, '/linked/private.txt').status, 403);
    for (const p of ['/../public-other/private.txt', '/%2e%2e%2fpublic-other/private.txt', '/%5c..%5cprivate', '/%00bad'])
      assert.equal(staticFile(inside, p).status, 403, p);
    assert.equal(staticFile(inside, '/%zz').status, 400); assert.equal(staticFile(inside, '/missing').status, 404);
    assert.equal(staticFile(inside, '/').status, 404);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
test('production HTTP server confines manifests/assets and survives malformed Host and URL input', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mototrack-static-http-'));
  const server = createStaticServer({ staticRoot: root, basePath: '/mobile' });
  try {
    await fs.mkdir(path.join(root, 'ios')); await fs.writeFile(path.join(root, 'ios', 'manifest.json'), '{"platform":"ios"}');
    await fs.writeFile(path.join(root, 'app.js'), 'console.log("app")');
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const manifest = await fetch(base + '/mobile/manifest', { headers: { 'expo-platform': 'ios' } });
    assert.equal(manifest.status, 200); assert.deepEqual(await manifest.json(), { platform: 'ios' });
    assert.equal((await fetch(base + '/mobile/manifest', { headers: { 'expo-platform': '../../app.json' } })).status, 404);
    assert.equal((await fetch(base + '/mobile/app.js')).status, 200);
    assert.equal((await fetch(base + '/mobile-other/app.js')).status, 404);
    assert.equal((await fetch(base + '/mobile/%2e%2e%2fprivate.txt')).status, 403);
    const raw = headers => new Promise((resolve, reject) => {
      http.get(base + '/mobile/app.js', { headers }, r => { r.resume(); r.on('end', () => resolve(r.statusCode)); }).on('error', reject);
    });
    assert.equal(await raw({ Host: '[' }), 200);
    assert.equal((await fetch(base + '/mobile/%zz')).status, 400);
    assert.equal((await fetch(base + '/mobile/app.js')).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
