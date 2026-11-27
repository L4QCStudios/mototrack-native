const assert = require('node:assert/strict');
const { beforeEach, afterEach, test } = require('node:test');
const withMaps = require('./with-mototrack-maps.cjs');
const app = require('../app.json').expo;
const FIXTURE_KEY = 'test-only-native-map-key-not-a-credential';

// Isolate this child process from the real secret. Never read or copy its value.
beforeEach(() => { process.env.GOOGLE_MAPS_ANDROID_API_KEY = FIXTURE_KEY; });
afterEach(() => { delete process.env.GOOGLE_MAPS_ANDROID_API_KEY; });

function configuration(metadata = []) {
  return withMaps({
    name: 'Map configuration fixture', slug: 'map-configuration-fixture',
    modRequest: { platform: 'android', modName: 'manifest', projectRoot: __dirname },
    modResults: { manifest: { application: [{ $: { 'android:name': '.MainApplication' }, 'meta-data': metadata }] } },
  });
}
const entries = result => result.modResults.manifest.application[0]['meta-data']
  .filter(item => item.$['android:name'] === 'com.google.android.geo.API_KEY');

test('the registered plugin writes the build-time key only to native manifest metadata', async () => {
  assert.ok(app.plugins.some(item => (Array.isArray(item) ? item[0] : item) === './plugins/with-mototrack-maps.cjs'));
  const config = configuration();
  const result = await config.mods.android.manifest(config);
  assert.equal(entries(result).length, 1);
  assert.equal(entries(result)[0].$['android:value'], FIXTURE_KEY);
  const { mods, modResults, modRequest, ...publicConfig } = result;
  assert.equal(JSON.stringify(publicConfig).includes(FIXTURE_KEY), false);
  assert.equal(JSON.stringify(app).includes(FIXTURE_KEY), false);
});
test('repeated application replaces stale metadata without duplicating the key', async () => {
  const config = configuration([{ $: { 'android:name': 'com.google.android.geo.API_KEY', 'android:value': 'test-only-old-key' } }]);
  const first = await config.mods.android.manifest(config);
  const second = await config.mods.android.manifest(first);
  assert.equal(entries(second).length, 1);
  assert.equal(entries(second)[0].$['android:value'], FIXTURE_KEY);
});
test('a missing build-time key fails explicitly without exposing credentials', async () => {
  delete process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const config = configuration();
  await assert.rejects(() => config.mods.android.manifest(config), /Android maps need GOOGLE_MAPS_ANDROID_API_KEY/);
});
