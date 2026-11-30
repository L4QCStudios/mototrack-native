import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { collectFacts, assessRelease, inspectPublicDocuments, readReleaseEvidence } from './release/readiness.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.some(arg => !['--json', '--verify-urls'].includes(arg))) {
  console.error('Usage: pnpm check:release [--json] [--verify-urls]'); process.exit(2);
}
try {
  const facts = collectFacts(root);
  const evidence = readReleaseEvidence(path.join(root, 'docs/release/evidence.json'));
  const publicDocuments = args.includes('--verify-urls') ? await inspectPublicDocuments(evidence.productionUrl) : undefined;
  const report = assessRelease(facts, evidence, {
    billingMode: process.env.MOTOTRACK_BILLING_MODE, publicDocuments,
  });
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(report.ready ? 'APP STORE RELEASE GATES PASSED' : 'NOT READY FOR APP STORE');
    console.log('Source fingerprint: ' + report.sourceSha256);
    for (const c of report.checks) console.log(`[${c.status.toUpperCase()}] ${c.label}\n  ${c.detail}`);
    console.log('\n' + report.notice);
  }
  process.exitCode = report.ready ? 0 : 1;
} catch {
  // Never echo environment, credentials or arbitrary response bodies into a release report.
  console.error('Release check could not read or validate required inputs. No ready verdict was produced.');
  process.exitCode = 2;
}
