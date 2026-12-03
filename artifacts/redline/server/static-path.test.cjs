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
  const webRoot = path.join(root, 'web');
  const publicRoot = path.join(root, 'public');
  await fs.mkdir(webRoot); await fs.mkdir(publicRoot);
  const server = createStaticServer({ staticRoot: root, webRoot, publicRoot, basePath: '/mobile' });
  try {
    await fs.mkdir(path.join(root, 'ios')); await fs.writeFile(path.join(root, 'ios', 'manifest.json'), '{"platform":"ios"}');
    await fs.writeFile(path.join(webRoot, 'index.html'), '<!doctype html><html><head><link rel="manifest" href="/manifest.json"></head><body>MotoTrack PWA</body></html>');
    await fs.writeFile(path.join(webRoot, 'app.js'), 'console.log("app")');
    await fs.writeFile(path.join(webRoot, 'manifest.json'), '{"name":"MotoTrack"}');
    await fs.writeFile(path.join(webRoot, 'icon-192.png'), 'png-icon');
    await fs.writeFile(path.join(webRoot, 'sw.js'), 'self.addEventListener("fetch",()=>{});');
    await fs.writeFile(path.join(webRoot, 'offline.html'), '<h1>You are offline</h1>');
    await fs.writeFile(path.join(publicRoot, 'manifest.json'), '{"name":"MotoTrack","short_name":"MotoTrack"}');
    await fs.writeFile(path.join(publicRoot, 'icon-192.png'), 'source-png-icon');
    await fs.writeFile(path.join(publicRoot, 'sw.js'), 'self.addEventListener("install",()=>{});');
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const manifest = await fetch(base + '/mobile/manifest', { headers: { 'expo-platform': 'ios' } });
    assert.equal(manifest.status, 200); assert.deepEqual(await manifest.json(), { platform: 'ios' });
    assert.equal((await fetch(base + '/mobile/manifest', { headers: { 'expo-platform': '../../app.json' } })).status, 404);
    const home = await fetch(base + '/mobile/');
    assert.equal(home.status, 200); assert.match(await home.text(), /MotoTrack PWA/);
    const pwaManifest = await fetch(base + '/mobile/manifest.json');
    assert.equal(pwaManifest.status, 200); assert.match(pwaManifest.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await pwaManifest.json(), { name: 'MotoTrack', short_name: 'MotoTrack' });
    assert.equal(await (await fetch(base + '/mobile/icon-192.png')).text(), 'source-png-icon');
    assert.equal(await (await fetch(base + '/mobile/sw.js')).text(), 'self.addEventListener("install",()=>{});');
    const clientRoute = await fetch(base + '/mobile/events/future-id', { headers: { accept: 'text/html' } });
    assert.equal(clientRoute.status, 200); assert.match(await clientRoute.text(), /MotoTrack PWA/);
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

test('public PWA files never fall through to the Expo landing page without a web export', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mototrack-pwa-fallback-'));
  const webRoot = path.join(root, 'web');
  const publicRoot = path.join(root, 'public');
  await fs.mkdir(webRoot); await fs.mkdir(publicRoot);
  const server = createStaticServer({ staticRoot: root, webRoot, publicRoot });
  try {
    await fs.writeFile(path.join(publicRoot, 'manifest.json'), '{"name":"MotoTrack"}');
    await fs.writeFile(path.join(publicRoot, 'sw.js'), 'self.addEventListener("install",()=>{});');
    await fs.writeFile(path.join(publicRoot, 'icon-192.png'), 'icon');
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const manifest = await fetch(base + '/manifest.json');
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await manifest.json(), { name: 'MotoTrack' });
    assert.match((await fetch(base + '/sw.js')).headers.get('content-type'), /javascript/);
    assert.equal((await fetch(base + '/icon-192.png')).status, 200);
    const home = await fetch(base + '/');
    assert.equal(home.status, 503);
    const homeText = await home.text();
    assert.match(homeText, /web build is unavailable/);
    assert.doesNotMatch(homeText, /Expo|Scan the QR/i);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
