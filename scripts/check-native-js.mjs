import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';

// Uses the managed Metro server; never starts a second server or prepares native projects.
const host = process.env.REPLIT_EXPO_DEV_DOMAIN;
if (!host) throw new Error('Start the managed Expo workflow before checking native JavaScript.');
const origin = new URL(host.startsWith('http') ? host : `https://${host}`);
const platforms = process.argv[2] ? [process.argv[2]] : ['ios', 'android'];
for (const platform of platforms) {
  if (!['ios', 'android'].includes(platform)) throw new Error('Use ios or android.');
  const manifestResponse = await fetch(origin, {
    headers: { 'expo-platform': platform, accept: 'application/expo+json' },
    signal: AbortSignal.timeout(120_000),
  });
  if (!manifestResponse.ok) throw new Error(`${platform}: manifest HTTP ${manifestResponse.status}`);
  const manifest = await manifestResponse.json();
  // Inspect only the launch URL: do not log/save the manifest or its public configuration.
  const launch = manifest.launchAsset?.url ?? manifest.bundleUrl;
  if (!launch) throw new Error(`${platform}: manifest has no launch asset.`);
  const url = new URL(launch, origin);
  if (['localhost', '127.0.0.1'].includes(url.hostname)) { url.protocol = origin.protocol; url.host = origin.host; }
  for (const [key, value] of Object.entries({ dev: 'false', lazy: 'false', hot: 'false', minify: 'false', 'transform.bytecode': '0' })) url.searchParams.set(key, value);
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`${platform}: Metro HTTP ${response.status}; inspect the managed Expo log.`);
  const source = await response.text();
  try { new Script(source, { filename: `${platform}.bundle` }); }
  catch (error) { throw new Error(`${platform}: JavaScript parse failed: ${error.message}`); }
  const dir = 'generated-artifacts/native-audit';
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/${platform}.bundle`, source);
  const result = { platform, bytes: Buffer.byteLength(source), sha256: createHash('sha256').update(source).digest('hex'), javascriptParsed: true };
  await writeFile(`${dir}/${platform}.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}
