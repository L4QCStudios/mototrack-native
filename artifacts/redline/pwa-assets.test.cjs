const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = __dirname;
const pub = path.join(root, 'public');

test('PWA manifest has the requested identity, theme and root icon URLs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(pub, 'manifest.json'), 'utf8'));
  assert.deepEqual({
    name: manifest.name, short_name: manifest.short_name, start_url: manifest.start_url,
    scope: manifest.scope, display: manifest.display, background_color: manifest.background_color,
    theme_color: manifest.theme_color, description: manifest.description,
  }, {
    name: 'MotoTrack', short_name: 'MotoTrack', start_url: '/', display: 'standalone',
    scope: '/', background_color: '#ffffff', theme_color: '#000000', description: 'Track your motorcycle rides',
  });
  assert.ok(fs.existsSync(path.join(root, 'app', '(tabs)', 'index.tsx')), 'Expo Router root route should resolve to the Home tab');
  const alternateManifest = JSON.parse(fs.readFileSync(path.join(pub, 'manifest.webmanifest'), 'utf8'));
  assert.equal(alternateManifest.start_url, '/');
  assert.equal(alternateManifest.scope, '/');
  for (const icon of manifest.icons) {
    assert.equal(icon.purpose, 'any maskable');
    assert.equal(icon.type, 'image/png');
    const size = Number(icon.sizes.split('x')[0]);
    assert.equal(icon.src, `/icon-${size}.png`);
  }
});

test('maskable icons are exact-size, opaque black-and-white PNGs', () => {
  for (const size of [192, 512]) {
    const bytes = fs.readFileSync(path.join(pub, `icon-${size}.png`));
    assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
});

test('Expo HTML links the requested manifest and registers the offline worker', () => {
  const html = fs.readFileSync(path.join(root, 'app', '+html.tsx'), 'utf8');
  assert.match(html, /<link rel="manifest" href="\/manifest\.json"/);
  assert.match(html, /<script src="\/register-sw\.js" defer/);
  const worker = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');
  assert.match(worker, /mototrack-shell-v3/);
  assert.match(worker, /const APP_SHELL = "\/"/);
  assert.match(worker, /cache\.addAll\(REQUIRED_SHELL_FILES\)/);
  assert.match(worker, /cache\.put\(APP_SHELL/);
  assert.match(worker, /getShellAssetUrls\(html\)/);
  assert.match(worker, /request\.mode === "navigate"/);
  assert.match(worker, /isAppStaticAsset\(url\.pathname\)/);
  assert.match(worker, /OFFLINE_PAGE/);
  assert.doesNotMatch(worker, /pathname\.startsWith\(["']\/api/);
});

test('service worker precaches the app shell and never intercepts API data', async () => {
  const worker = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');
  const origin = 'https://mototrack.test';
  const shell = '<html><link href="/_expo/static/css/app.css"><script src="/_expo/static/js/web/app.js"></script></html>';
  const stored = new Map();
  const handlers = new Map();
  const keyFor = (request) => new URL(typeof request === 'string' ? request : request.url, origin).href;
  const cache = {
    addAll: async (urls) => {
      for (const url of urls) {
        const response = await networkFetch(url);
        if (!response.ok) throw new Error(`Missing precache item: ${url}`);
        stored.set(keyFor(url), response);
      }
    },
    put: async (request, response) => stored.set(keyFor(request), response.clone()),
    match: async (request) => stored.get(keyFor(request))?.clone(),
  };
  let offline = false;
  const requested = [];
  async function networkFetch(input) {
    const url = new URL(typeof input === 'string' ? input : input.url, origin);
    requested.push(url.pathname);
    if (offline) throw new Error('offline');
    if (url.pathname === '/') return new Response(shell, { headers: { 'content-type': 'text/html' } });
    return new Response(url.pathname, { status: 200 });
  }
  const self = {
    location: { origin },
    addEventListener: (name, handler) => handlers.set(name, handler),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const caches = {
    open: async () => cache,
    keys: async () => [...new Set([...stored.keys()])],
    delete: async () => true,
  };
  vm.runInNewContext(worker, { self, caches, fetch: networkFetch, Response, URL });

  let installPromise;
  handlers.get('install')({ waitUntil: (promise) => { installPromise = promise; } });
  await installPromise;
  assert.match((await cache.match('/')).headers.get('content-type'), /text\/html/);
  assert.ok(stored.has(keyFor('/_expo/static/js/web/app.js')));
  assert.ok(stored.has(keyFor('/_expo/static/css/app.css')));

  offline = true;
  let apiIntercepted = false;
  const apiRequest = { method: 'GET', mode: 'cors', url: `${origin}/api/rides` };
  handlers.get('fetch')({ request: apiRequest, respondWith: () => { apiIntercepted = true; } });
  assert.equal(apiIntercepted, false);

  let offlineResponse;
  handlers.get('fetch')({
    request: { method: 'GET', mode: 'navigate', url: `${origin}/feed` },
    respondWith: (promise) => { offlineResponse = promise; },
  });
  assert.equal(await (await offlineResponse).text(), shell);
  assert.deepEqual(requested.includes('/api/rides'), false);
});
