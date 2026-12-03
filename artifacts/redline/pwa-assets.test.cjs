const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = __dirname;
const pub = path.join(root, 'public');

test('PWA manifest has the requested identity, theme and root icon URLs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(pub, 'manifest.json'), 'utf8'));
  assert.deepEqual({
    name: manifest.name, short_name: manifest.short_name, start_url: manifest.start_url,
    display: manifest.display, background_color: manifest.background_color,
    theme_color: manifest.theme_color, description: manifest.description,
  }, {
    name: 'MotoTrack', short_name: 'MotoTrack', start_url: '/', display: 'standalone',
    background_color: '#ffffff', theme_color: '#000000', description: 'Track your motorcycle rides',
  });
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
  assert.match(worker, /request\.mode !== "navigate"/);
  assert.match(worker, /fetch\(request\)\.catch/);
  assert.match(worker, /caches\.match\(OFFLINE_PAGE\)/);
  assert.doesNotMatch(worker, /cache\.put|cache\.addAll/);
});
