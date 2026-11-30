import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync, lstatSync } from 'node:fs';
import path from 'node:path';

const evidenceGates = {
  appleMembership: 'Apple Developer membership',
  paidAppsAgreements: 'Paid Apps Agreement, tax and banking setup',
  annualStoreProduct: 'Real monthly and annual auto-renewing store products',
  purchaseLifecycle: 'Real-store purchase, restore, renewal, refund and expiry verification',
  verifiedAds: 'Provider-verified rewarded ads',
  productionAuthentication: 'Published production sign-in and account isolation',
  signedBuildIdentity: 'Signed build identity matches App Store Connect',
  nativePrivacyManifest: 'Built-app privacy manifests and SDK declarations',
  physicalDevice: 'Physical-phone recording, recovery, music, battery, maps and Photos',
  pushAndWorkers: 'Production notification delivery, scheduling and job monitoring',
  moderationOperations: 'Content filtering, reports, blocking and moderation response',
  deletionAndRetention: 'Provider deletion, storage cleanup, backups and retention policy',
  legalAndLanguageReview: 'Publisher legal approval, age rating and legal-language review',
};
const sourceRoots = ['artifacts/redline/app', 'artifacts/redline/components', 'artifacts/redline/lib',
  'artifacts/redline/plugins', 'artifacts/redline/locales', 'artifacts/redline/assets/images',
  'artifacts/api-server/src', 'artifacts/mototrack-ui/src', 'lib/i18n/src', 'lib/api-spec'];
const sourceFiles = ['package.json', 'pnpm-lock.yaml', 'artifacts/redline/package.json',
  'artifacts/redline/app.json', 'artifacts/api-server/package.json'];
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
export function readReleaseEvidence(file) { return readJson(file); }

export function sourceFingerprint(root) {
  const files = [...sourceFiles];
  function walk(relative) {
    if (!existsSync(path.join(root, relative))) return;
    for (const name of readdirSync(path.join(root, relative)).sort()) {
      if (['node_modules', 'dist', '.expo', '.cache', '.git'].includes(name)) continue;
      const rel = path.posix.join(relative, name), stat = lstatSync(path.join(root, rel));
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) walk(rel);
      else if (/\.(?:[cm]?[jt]sx?|json|ya?ml|css|png|svg)$/.test(name)) files.push(rel);
    }
  }
  sourceRoots.forEach(walk);
  const hash = createHash('sha256');
  for (const rel of [...new Set(files)].sort()) {
    hash.update(rel + '\0');
    hash.update(existsSync(path.join(root, rel)) ? readFileSync(path.join(root, rel)) : '[missing]');
    hash.update('\0');
  }
  return hash.digest('hex');
}
export function collectFacts(root) {
  const read = rel => existsSync(path.join(root, rel)) ? readFileSync(path.join(root, rel), 'utf8') : '';
  const app = readJson(path.join(root, 'artifacts/redline/app.json')).expo;
  const legal = readJson(path.join(root, 'artifacts/api-server/src/lib/legal/settings.json'));
  const plugin = name => app.plugins?.find(p => Array.isArray(p) && p[0] === name)?.[1] ?? {};
  const iconPath = path.resolve(root, 'artifacts/redline', app.icon ?? '[missing]');
  let icon = { valid: false, width: null, height: null, alphaChannel: null };
  if (existsSync(iconPath)) {
    const bytes = readFileSync(iconPath);
    if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      icon = { valid: true, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20),
        alphaChannel: [4, 6].includes(bytes[25]) || bytes.includes(Buffer.from('tRNS')) };
    }
  }
  const purchaseClient = read('artifacts/redline/lib/revenuecat.tsx');
  const purchaseServer = read('artifacts/api-server/src/lib/revenuecat.ts');
  const adClient = read('artifacts/redline/app/upgrade.tsx');
  const adServer = read('artifacts/api-server/src/lib/ride-allowance.ts');
  return {
    sourceSha256: sourceFingerprint(root), app, legal, icon,
    packageManager: readJson(path.join(root, 'package.json')).packageManager,
    lockfile: existsSync(path.join(root, 'pnpm-lock.yaml')),
    background: plugin('expo-location'),
    camera: plugin('expo-camera'), imagePicker: plugin('expo-image-picker'),
    testOnlyPurchases: /mode\s*!==\s*['"]test['"]/.test(purchaseClient) &&
      purchaseServer.includes('verifiedTestExpiry') && !/verified(?:Live|Production)Expiry/.test(purchaseServer),
    simulatedAds: /useCompleteSimulatedRideReward|simulation_completed:\s*true/.test(adClient) ||
      /Simulation only/.test(adServer),
    rewardedAdsDisabled: /available:\s*false/.test(read('artifacts/api-server/src/routes/rewarded-ads.ts')),
    legalHasDraftWording: /\bpre-release.*draft\b/i.test(read('artifacts/api-server/src/lib/legal/content.ts')),
  };
}
export function publicProductionUrl(value) {
  try {
    const url = new URL(value);
    const h = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash ||
      !h.includes('.') || h.endsWith('.replit.dev') || h === 'localhost' || h.endsWith('.localhost') ||
      h.endsWith('.local') || /^[\d.:]+$/.test(h) || h.includes(':') ||
      h.endsWith('.example.com') || ['example.com','example.org','example.net'].includes(h)) return null;
    return url;
  } catch { return null; }
}
export async function inspectPublicDocuments(base, fetcher = fetch) {
  const url = publicProductionUrl(base);
  if (!url) return { status: 'failed', detail: 'No verified public production HTTPS URL; preview/sample URLs are not acceptable.' };
  for (const slug of ['privacy', 'terms', 'support']) {
    try {
      const response = await fetcher(new URL('/api/legal/' + slug, url), {
        redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { Accept: 'text/html' },
      });
      if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html'))
        return { status: 'failed', detail: 'A public legal/support URL is unavailable or redirects; verify hosting and visibility.' };
      const text = await response.text();
      if (!new RegExp(`data-legal-document=["']${slug}["']`).test(text) ||
        !/data-legal-status=["']approved["']/.test(text))
        return { status: 'failed', detail: 'The public URL is not the expected approved document (draft/login pages do not pass).' };
    } catch {
      return { status: 'unverified', detail: 'Public document check could not complete; no successful access was assumed.' };
    }
  }
  return { status: 'passed', detail: 'All three expected approved documents returned HTTPS 200 without authentication or redirects.' };
}

export function assessRelease(facts, evidence, options = {}) {
  const now = options.now ?? new Date(), checks = [];
  const add = (id, label, status, detail) => checks.push({ id, label, status, detail });
  const testMode = options.billingMode;
  const price = evidence?.intendedAnnualPrice;
  add('annualPlan', 'Approved intended annual plan',
    price?.amount === 34.99 && price.currency === 'USD' && price.period === 'P1Y' &&
      price.autoRenewing === true ? 'passed' : 'failed',
    'Target is USD 34.99/year, auto-renewing; this does not verify the live store catalog.');
  const monthly = evidence?.intendedMonthlyPrice;
  add('monthlyPlan', 'Approved intended monthly plan',
    monthly?.amount === 5.99 && monthly.currency === 'USD' && monthly.period === 'P1M' &&
      monthly.autoRenewing === true ? 'passed' : 'failed',
    'Target is USD 5.99/month, auto-renewing, with the same Pro access. Live products and both paywall choices still need verification.');
  add('testPurchases', 'Workspace Test Store purchases off',
    testMode === 'disabled' ? 'passed' : testMode === 'test' ? 'failed' : 'unverified',
    testMode === 'disabled' ? 'Workspace purchase mode is disabled; this is not live billing activation.' :
      'Explicitly verify disabled Test Store mode; production configuration is a separate gate.');
  add('purchaseImplementation', 'Production billing implementation',
    facts.testOnlyPurchases ? 'failed' : 'unverified',
    facts.testOnlyPurchases ? 'Current purchase code accepts only Test Store mode. Configure real-store verification separately.' :
      'Source no longer matches the known test-only implementation; real-store evidence is still required.');
  add('advertisingImplementation', 'Production advertising implementation',
    facts.simulatedAds || facts.rewardedAdsDisabled ? 'failed' : 'unverified',
    facts.rewardedAdsDisabled ? 'Rewarded ads are explicitly disabled pending a supported native integration. Prepared verification is not live ad delivery.' :
    facts.simulatedAds ? 'Known simulated ad completion remains. This check does not implement an ad provider or production guard.' :
      'No known simulation signature found; this alone does not prove provider verification.');
  // A conservative source scan cannot certify arbitrary replacement payment/ad code.
  // A current, referenced lifecycle review can clear only those UNVERIFIED findings.
  add('legal', 'Final public policy and terms content',
    facts.legal.reviewStatus === 'approved' && !facts.legalHasDraftWording &&
      !!facts.legal.effectiveDate && !!facts.legal.retentionPolicyApproved &&
      !!facts.legal.publisherName?.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(facts.legal.supportEmail ?? '')
      ? 'unverified' : 'failed',
    'Draft wording, missing publisher/contact, unapproved retention or missing effective date block release. Approval also needs public URL and legal review evidence.');
  add('packageManager', 'Pinned package manager and lockfile',
    /^pnpm@\d+\.\d+\.\d+$/.test(facts.packageManager ?? '') && facts.lockfile ? 'passed' : 'failed',
    'Checks the exact declaration and lockfile presence, not a clean install or store build.');
  add('background', 'Background location declarations',
    facts.background.isIosBackgroundLocationEnabled && facts.background.isAndroidBackgroundLocationEnabled &&
      facts.background.isAndroidForegroundServiceEnabled &&
      !!facts.background.locationWhenInUsePermission && !!facts.background.locationAlwaysAndWhenInUsePermission ? 'passed' : 'failed',
    'Declaration check only; signed manifests and locked-screen phone behavior need separate evidence.');
  add('audio', 'No microphone request from camera/photo configuration',
    facts.camera.microphonePermission === false && facts.camera.recordAudioAndroid === false &&
      facts.imagePicker.microphonePermission === false &&
      facts.app.android?.blockedPermissions?.includes('android.permission.RECORD_AUDIO') ? 'passed' : 'failed',
    'No microphone permission is requested by these declarations. This does not prove music coexistence on a phone.');
  add('icon', 'Source app icon dimensions',
    facts.icon.valid && facts.icon.width === 1024 && facts.icon.height === 1024 ? 'passed' : 'failed',
    'Requires a 1024×1024 source PNG; final asset-catalog appearance still requires signed-build review.');
  add('iconAlpha', 'Source icon alpha channel',
    facts.icon.valid && facts.icon.alphaChannel === false ? 'passed' : 'unverified',
    facts.icon.alphaChannel ? 'PNG can carry alpha; verify the built iOS app icon has no alpha before submission.' : 'No source PNG alpha channel detected.');
  add('identityDeclaration', 'iOS bundle identity declaration', facts.app.ios?.bundleIdentifier ? 'passed' : 'unverified',
    facts.app.ios?.bundleIdentifier ? 'Declared ID still needs a match against the signed app and App Store Connect.' :
      'No iOS ID is declared here. Capture any Launch-assigned identity and verify the signed app/store match; do not invent or change it.');
  const validEvidence = {};
  const schemaValid = evidence?.schemaVersion === 1 && evidence.checks && typeof evidence.checks === 'object';
  if (!schemaValid) add('evidenceSchema', 'Release evidence format', 'failed', 'Missing/unsupported evidence schema cannot produce a ready result.');
  for (const [id, label] of Object.entries(evidenceGates)) {
    const e = schemaValid ? evidence.checks[id] : null;
    const age = +now - Date.parse(e?.checkedAt ?? '');
    const valid = e?.status === 'verified' && e.sourceSha256 === facts.sourceSha256 &&
      typeof e.reference === 'string' && e.reference.trim().length >= 12 &&
      Number.isFinite(age) && age >= 0 && age <= 7 * 86400000;
    validEvidence[id] = valid;
    add(id, label, valid ? 'passed' : ['failed','pending'].includes(e?.status) ? 'failed' : 'unverified',
      valid ? 'Current, source-matched evidence reference recorded. This command does not independently validate provider or device evidence.' :
        'Requires a non-secret evidence reference, matching source fingerprint and verification timestamp within seven days; a checkbox alone is not proof.');
  }
  if (!facts.testOnlyPurchases && validEvidence.purchaseLifecycle)
    checks.find(c => c.id === 'purchaseImplementation').status = 'passed';
  if (!facts.simulatedAds && !facts.rewardedAdsDisabled && validEvidence.verifiedAds)
    checks.find(c => c.id === 'advertisingImplementation').status = 'passed';
  if (validEvidence.legalAndLanguageReview && checks.find(c => c.id === 'legal').status === 'unverified')
    checks.find(c => c.id === 'legal').status = 'passed';
  if (validEvidence.signedBuildIdentity && checks.find(c => c.id === 'identityDeclaration').status === 'unverified')
    checks.find(c => c.id === 'identityDeclaration').status = 'passed';
  if (!publicProductionUrl(evidence?.productionUrl))
    add('publicDocuments', 'Public production policy/support URLs', 'failed', 'No public production URL is recorded. Obtain it from deployment metadata after authorized publishing.');
  else add('publicDocuments', 'Public production policy/support URLs',
    options.publicDocuments?.status ?? 'unverified',
    options.publicDocuments?.detail ?? 'Run with --verify-urls to check the actual public documents; a configured URL alone is not proof.');
  return {
    generatedAt: now.toISOString(), sourceSha256: facts.sourceSha256,
    ready: checks.every(c => c.status === 'passed'), checks,
    intendedAnnualPrice: evidence?.intendedAnnualPrice ?? null,
    intendedMonthlyPrice: evidence?.intendedMonthlyPrice ?? null,
    notice: 'Release gate report, not Apple approval, legal advice, publishing authorization or independent validation of manually supplied evidence.',
  };
}
