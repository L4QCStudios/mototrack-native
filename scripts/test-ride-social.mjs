import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const out = path.resolve('generated-artifacts/ride-tests');
function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(process.execPath, ['scripts/extract-i18n.cjs']);
run('pnpm', ['--filter', '@workspace/api-server', 'exec', 'esbuild',
  'src/lib/social/geometry.test.ts', 'src/routes/ride-social.test.ts',
  'src/routes/cross-account.test.ts',
  'src/routes/community-moderation.test.ts',
  'src/routes/ride-share-preview.test.ts',
  'src/routes/redline.test.ts', 'src/routes/ride-allowance.test.ts',
  'src/routes/discovery.test.ts',
  'src/routes/rewarded-ads.test.ts',
  'src/routes/reward-recovery.test.ts',
  'src/routes/ride-categories.test.ts',
  'src/routes/personal-stats.test.ts',
  'src/routes/app-tour.test.ts', '../redline/lib/garage-access.test.ts',
  'src/routes/account-preferences.test.ts',
  'src/routes/billing.test.ts', '../redline/lib/purchases/session.test.ts',
  '../redline/lib/recording/outbox-model.test.ts', '../redline/lib/recording/engine.test.ts',
  '../redline/lib/power-policy.test.ts', '../redline/lib/recording/quality.test.ts',
  '../redline/lib/stat-periods.test.ts',
  '../redline/lib/ride-metrics.test.ts',
  '../redline/lib/ride-read.test.ts',
  '../redline/lib/social-client.test.ts',
  'src/lib/ride-reminders/reminders.test.ts', 'src/lib/ride-reminders/garage.test.ts', 'src/lib/ride-reminders/events.test.ts', 'src/routes/nearby-events.test.ts', '../redline/lib/reminders/revocation.test.ts',
  'src/lib/leaderboard/leaderboard.test.ts',
  'src/lib/ride-overlay/overlay.test.ts',
  '--bundle', '--platform=node', '--format=cjs',
  '--inject:' + path.resolve('scripts/community-test-scanner.ts'),
  '--external:sharp', '--external:openai',
  '--external:pg', '--external:pino', '--external:pino-http', '--external:@clerk/express',
  '--external:@resvg/resvg-wasm',
  '--external:@replit/connectors-sdk',
  '--out-extension:.js=.cjs', '--outdir=' + out]);
function tests(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? tests(path.join(dir, entry.name)) : entry.name.endsWith('.test.cjs') ? [path.join(dir, entry.name)] : []); }
// DB suites assert preservation of pre-existing rows: never race their fixtures.
run(process.execPath, ['--test', '--test-concurrency=1', ...tests(out),
  path.resolve('artifacts/redline/components/ride-share-preview.test.cjs'),
  path.resolve('scripts/i18n.test.cjs'),
  path.resolve('artifacts/redline/plugins/with-mototrack-maps.test.cjs'),
  path.resolve('artifacts/redline/server/static-path.test.cjs'),
  path.resolve('artifacts/redline/lib/reminders/music-compatibility.test.cjs'),
  path.resolve('artifacts/redline/lib/reminders/ride-notifications.test.cjs'),
  path.resolve('artifacts/redline/lib/review-photo-url.test.cjs'),
  path.resolve('artifacts/redline/lib/startup-fonts.test.cjs'),
  path.resolve('artifacts/redline/lib/reminders/account-first.test.cjs'),
  path.resolve('artifacts/redline/components/auth-navigation.test.cjs'),
  path.resolve('artifacts/redline/components/authenticator-qr.test.cjs'),
  path.resolve('artifacts/redline/components/ride-card-access.test.cjs'),
  path.resolve('artifacts/redline/lib/crew-code.test.cjs'),
  path.resolve('artifacts/redline/components/web-tab-scene.test.cjs'),
  path.resolve('artifacts/redline/components/web-event-entry.test.cjs'),
  path.resolve('artifacts/redline/components/event-form.test.cjs'),
  path.resolve('artifacts/redline/components/usage-leaderboard.test.cjs'),
  path.resolve('artifacts/redline/lib/ride-export/delivery.test.cjs'),
  path.resolve('artifacts/redline/components/ride-export.test.cjs'),
  path.resolve('artifacts/redline/components/crew-invite.test.cjs'),
  path.resolve('artifacts/redline/lib/event-location.test.cjs'),
  path.resolve('artifacts/redline/lib/event-discovery.test.cjs'),
  path.resolve('artifacts/redline/components/event-meeting-point.test.cjs'),
  path.resolve('artifacts/redline/components/ride-categories.test.cjs'),
  path.resolve('artifacts/redline/components/garage-service.test.cjs'),
  path.resolve('artifacts/redline/components/ride-outbox.test.cjs'),
  path.resolve('artifacts/redline/lib/recording/outbox-persistence.test.cjs'),
  path.resolve('artifacts/redline/components/stats-view.test.cjs'),
  path.resolve('artifacts/redline/components/rewarded-ads.test.cjs'),
  path.resolve('artifacts/redline/lib/ride-privacy-cache.test.cjs'),
  path.resolve('artifacts/redline/lib/app-tour.test.cjs')], {
  ...process.env, NODE_ENV: 'test', MOTOTRACK_TEST_ROOT: process.cwd(), NODE_PATH: path.resolve('artifacts/api-server/node_modules'),
});
