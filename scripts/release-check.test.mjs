import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assessRelease, inspectPublicDocuments, publicProductionUrl, readReleaseEvidence } from './release/readiness.mjs';

const now = new Date('2026-11-30T06:00:00Z');
const sha = 'a'.repeat(64);
function fixture() {
  const facts = {
    sourceSha256: sha, testOnlyPurchases: false, simulatedAds: false, legalHasDraftWording: false,
    legal: { reviewStatus: 'approved', effectiveDate: '2026-11-30', retentionPolicyApproved: true,
      publisherName: 'Fixture Publisher', supportEmail: 'support@fixture.invalid' },
    app: { ios: { bundleIdentifier: 'invalid.fixture.app' }, android: { blockedPermissions: ['android.permission.RECORD_AUDIO'] } },
    packageManager: 'pnpm@10.26.1', lockfile: true,
    background: { isIosBackgroundLocationEnabled: true, isAndroidBackgroundLocationEnabled: true,
      isAndroidForegroundServiceEnabled: true, locationWhenInUsePermission: 'Fixture permission',
      locationAlwaysAndWhenInUsePermission: 'Fixture background permission' },
    camera: { microphonePermission: false, recordAudioAndroid: false }, imagePicker: { microphonePermission: false },
    icon: { valid: true, width: 1024, height: 1024, alphaChannel: false },
  };
  const evidence = { schemaVersion: 1, productionUrl: 'https://fixture.replit.app',
    intendedAnnualPrice: { amount: 34.99, currency: 'USD', period: 'P1Y', autoRenewing: true },
    intendedMonthlyPrice: { amount: 5.99, currency: 'USD', period: 'P1M', autoRenewing: true }, checks: {} };
  for (const id of ['appleMembership','paidAppsAgreements','annualStoreProduct','purchaseLifecycle','verifiedAds',
    'productionAuthentication','signedBuildIdentity','nativePrivacyManifest','physicalDevice','pushAndWorkers',
    'moderationOperations','deletionAndRetention','legalAndLanguageReview']) {
    evidence.checks[id] = { status: 'verified', checkedAt: now.toISOString(), sourceSha256: sha,
      reference: 'Synthetic test evidence only; not an actual verification.' };
  }
  return { facts, evidence, options: { now, billingMode: 'disabled',
    publicDocuments: { status: 'passed', detail: 'Synthetic fixture, no network request.' } } };
}
function assess(f) { return assessRelease(f.facts, f.evidence, f.options); }

test('complete synthetic evidence exercises success without enabling any service', () => {
  const f = fixture(); assert.equal(assess(f).ready, true);
});
test('no evidence never yields a ready result', () => {
  const f = fixture(); f.evidence = null; assert.equal(assess(f).ready, false);
});
test('unsupported evidence schema fails closed', () => {
  const f = fixture(); f.evidence.schemaVersion = 99; assert.equal(assess(f).ready, false);
});
test('test-only purchase code cannot be cleared by manual attestations', () => {
  const f = fixture(); f.facts.testOnlyPurchases = true; assert.equal(assess(f).ready, false);
});
test('known simulated ads cannot be cleared by manual attestations', () => {
  const f = fixture(); f.facts.simulatedAds = true; assert.equal(assess(f).ready, false);
});
test('deliberately disabled ads cannot be certified as working by manual attestations', () => {
  const f = fixture(); f.facts.rewardedAdsDisabled = true; assert.equal(assess(f).ready, false);
});
test('enabled or unknown Test Store mode does not pass', () => {
  for (const mode of ['test', undefined]) {
    const f = fixture(); f.options.billingMode = mode; assert.equal(assess(f).ready, false);
  }
});
test('draft wording cannot be overridden by an approved flag', () => {
  const f = fixture(); f.facts.legalHasDraftWording = true; assert.equal(assess(f).ready, false);
});
test('missing contact, effective date and retention each block release', () => {
  for (const field of ['publisherName', 'supportEmail', 'effectiveDate', 'retentionPolicyApproved']) {
    const f = fixture(); f.facts.legal[field] = null; assert.equal(assess(f).ready, false);
  }
});
test('a wrong annual price, currency, period or recurrence blocks release', () => {
  for (const [field, value] of [['amount', 39.99], ['currency', 'EUR'], ['period', 'P1M'], ['autoRenewing', false]]) {
    const f = fixture(); f.evidence.intendedAnnualPrice[field] = value; assert.equal(assess(f).ready, false);
  }
});
test('monthly is required at the approved price and recurring period', () => {
  for (const patch of [null, { amount: 9.99 }, { currency: 'EUR' }, { period: 'P1Y' }, { autoRenewing: false }]) {
    const f = fixture();
    if (patch === null) delete f.evidence.intendedMonthlyPrice;
    else Object.assign(f.evidence.intendedMonthlyPrice, patch);
    assert.equal(assess(f).ready, false);
  }
});
test('stale, future, unreferenced and source-mismatched evidence cannot pass', () => {
  for (const patch of [
    { checkedAt: '2026-11-01T06:00:00Z' }, { checkedAt: '2026-12-01T06:00:00Z' },
    { reference: '' }, { sourceSha256: 'b'.repeat(64) }, { status: 'pending' },
  ]) {
    const f = fixture(); Object.assign(f.evidence.checks.physicalDevice, patch);
    assert.equal(assess(f).ready, false);
  }
});
test('a configured URL is not proof of actual public access', () => {
  const f = fixture(); delete f.options.publicDocuments; assert.equal(assess(f).ready, false);
});
test('native permission regressions, invalid icon and alpha do not pass', () => {
  for (const change of [
    f => f.facts.background.isIosBackgroundLocationEnabled = false,
    f => f.facts.camera.recordAudioAndroid = true,
    f => f.facts.icon.width = 512,
    f => f.facts.icon.alphaChannel = true,
  ]) { const f = fixture(); change(f); assert.equal(assess(f).ready, false); }
});
test('preview, example, local, credential-bearing and numeric hosts are not production URLs', () => {
  for (const value of [null, 'oops', 'http://fixture.replit.app', 'https://abc.replit.dev',
    'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://10.0.0.1', 'https://machine.local',
    'https://example.com', 'https://login:password@fixture.invalid', 'https://fixture.invalid/?token=value']) {
    assert.equal(publicProductionUrl(value), null);
  }
});
test('login/draft HTML and redirects are not approved public policies', async () => {
  for (const response of [
    new Response('<html>Sign in</html>', { headers: { 'content-type': 'text/html' } }),
    new Response('<body data-legal-document="privacy" data-legal-status="draft">', { headers: { 'content-type': 'text/html' } }),
    new Response(null, { status: 302, headers: { location: '/sign-in' } }),
  ]) {
    const result = await inspectPublicDocuments('https://fixture.replit.app', async () => response);
    assert.equal(result.status, 'failed');
  }
});
test('three correctly identified public approved documents are required', async () => {
  const calls = [];
  const result = await inspectPublicDocuments('https://fixture.replit.app', async (url, options) => {
    const slug = url.pathname.split('/').at(-1); calls.push(slug);
    assert.equal(options.redirect, 'manual');
    return new Response(`<body data-legal-document="${slug}" data-legal-status="approved">`, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.status, 'passed'); assert.deepEqual(calls, ['privacy','terms','support']);
});
test('network failure remains unverified', async () => {
  const result = await inspectPublicDocuments('https://fixture.replit.app', async () => { throw new Error('offline'); });
  assert.equal(result.status, 'unverified');
});
test('malformed evidence JSON fails instead of falling back to defaults', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mototrack-readiness-'));
  try {
    const file = path.join(dir, 'evidence.json'); writeFileSync(file, '{"checks":');
    assert.throws(() => readReleaseEvidence(file));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
