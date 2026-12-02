import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import express from "express";
import legal from "./legal";
import { APPLE_STANDARD_EULA_URL, legalDocuments, type LegalDocument } from "../lib/legal/content";
import { getLegalConfig, isEnglishWordingApproved } from "../lib/legal/config";
import { renderLegalPage } from "../lib/legal/render";

test("legal pages are public, identified, draft, and script-free with hash-based CSP", async () => {
  const app = express();
  app.use("/api/legal", legal);
  app.use((_req, res) => { res.status(401).send("Fixture sign-in required"); });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  try {
    for (const slug of ["privacy", "terms", "support"]) {
      const res = await fetch(`http://127.0.0.1:${address.port}/api/legal/${slug}`, {
        headers: { Authorization: "Bearer deliberately-invalid-fixture" },
      });
      const html = await res.text();
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type") ?? "", /text\/html/);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("referrer-policy"), "no-referrer");
      assert.equal(res.headers.get("set-cookie"), null);
      assert.match(html, new RegExp(`data-legal-document="${slug}"`));
      assert.match(html, /data-legal-status="draft"/);
      assert.match(html, /<html lang="en">/);
      assert.doesNotMatch(html, /<script\b|<iframe\b|src=["']https?:\/\//i);
      const externalLinks = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(match => match[1]);
      assert.deepEqual(externalLinks, slug === "terms" ? [APPLE_STANDARD_EULA_URL] : []);
      const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
      assert(css);
      assert.match(res.headers.get("content-security-policy") ?? "",
        new RegExp(createHash("sha256").update(css).digest("base64").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.doesNotMatch(res.headers.get("content-security-policy") ?? "", /unsafe-inline|unsafe-eval/);
      for (const target of ["privacy", "terms", "support"]) assert(html.includes(`/api/legal/${target}`));
    }
    const missing = await fetch(`http://127.0.0.1:${address.port}/api/legal/not-a-document`);
    assert.equal(missing.status, 404);
  } finally { await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); }
});
test("publisher and document fields cannot inject markup or mail headers", () => {
  const config = { ...getLegalConfig(), publisherName: '<img src=x onerror="alert(1)">',
    operatorName: '<img src=x onerror="alert(2)">', publisherRegion: '<script>alert(3)</script>',
    supportEmail: 'hello@example.invalid\r\nBcc:other@example.invalid',
    privacyEmail: 'privacy@example.invalid\r\nBcc:other@example.invalid' };
  const document: LegalDocument = { ...legalDocuments.support, title: "</title><script>alert(1)</script>" };
  const html = renderLegalPage(document, config);
  assert.doesNotMatch(html, /<img\b|<script\b|mailto:/);
  assert.match(html, /&#60;img/);
  assert.match(html, /not a valid email address/);
});

test("individual operator, state and approved privacy contact appear without inventing a company", () => {
  const config = getLegalConfig();
  assert.equal(config.operatorType, "individual_unregistered_trade_name");
  assert.equal(config.publisherRegion, "Utah");
  assert.equal(config.privacyEmail, config.supportEmail);
  for (const document of Object.values(legalDocuments)) {
    const html = renderLegalPage(document, config);
    assert(html.includes(config.operatorName!));
    assert.match(html, /data-legal-operator/);
    assert.match(html, /data-legal-region>Utah/);
    assert.match(html, /data-legal-privacy-contact/);
    assert.match(html, /no registered company or LLC represented/);
    assert.match(html, /not legal advice/);
  }
});

test("proposed English clauses disclose rights and limits without claiming enabled ads or full screening", () => {
  const privacy = renderLegalPage(legalDocuments.privacy, getLegalConfig());
  for (const section of ["rights-process", "purposes", "storage-security", "browser-children-changes"])
    assert(privacy.includes(`id="s-${section}"`));
  assert.match(privacy, /does not guarantee that every displayed field or item was checked/);
  assert.match(privacy, /not publicly enabled/);
  assert.match(privacy, /48 hours/);
  const terms = renderLegalPage(legalDocuments.terms, getLegalConfig());
  for (const section of ["accounts", "ownership", "availability", "responsibility", "law-changes"])
    assert(terms.includes(`id="s-${section}"`));
  assert.match(terms, /5\.99 per month/);
  assert.match(terms, /34\.99 per year/);
  assert.match(terms, /Both are auto-renewing/);
  assert.match(terms, /Simulated views, client completion buttons and unverified callbacks do not earn credits/);
});
test("a valid public contact is encoded and missing details remain unresolved", () => {
  const html = renderLegalPage(legalDocuments.support, {
    ...getLegalConfig(), publisherName: "Fixture & Publisher", supportEmail: "support+app@example.invalid",
  });
  assert.match(html, /Fixture &#38; Publisher/);
  assert.match(html, /mailto:support%2Bapp@example.invalid/);
  const draft = renderLegalPage(legalDocuments.privacy, {
    ...getLegalConfig(), publisherName: null, supportEmail: null,
  });
  assert.match(draft, /Not yet confirmed/);
  assert.match(draft, /Draft/);
});

test("English wording approval is content-bound and does not adopt or publish policies", () => {
  const config = getLegalConfig();
  assert.equal(config.englishWordingApproved, true);
  assert.equal(config.englishWordingApproval?.scope, "wording_only");
  assert.equal(config.englishWordingApproval?.contentSha256, config.contentSha256);
  assert.equal(isEnglishWordingApproved("changed-content-hash"), false);
  assert.ok(config.publisherName?.trim());
  assert.ok(config.supportEmail?.trim());
  assert.equal(config.status, "draft");
  assert.equal(config.reviewStatus, "draft");
  assert.equal(config.effectiveDate, null);
  assert.equal(config.retentionPolicyApproved, false);
  assert.equal(config.reviewedContentSha256, null);
  assert(!config.unresolved.some(item => /identity is not confirmed|contact is not confirmed/.test(item)));
  for (const document of Object.values(legalDocuments)) {
    const html = renderLegalPage(document, config);
    assert(html.includes(config.publisherName!));
    assert(html.includes(config.supportEmail!));
    assert.match(html, /data-legal-status="draft"/);
    assert.match(html, /Pre-release draft/);
  }
});

test("publisher country, intended age and iOS license remain distinct from approval", () => {
  const config = getLegalConfig();
  assert.equal(config.publisherCountry, "United States of America");
  assert.equal(config.minimumAccountAge, 16);
  assert.equal(config.iosEula, "apple_standard");
  assert.equal(config.status, "draft");
  assert(config.unresolved.some(item => /enforced across registration and sign-in/.test(item)));
  const privacy = renderLegalPage(legalDocuments.privacy, config);
  assert.match(privacy, /minimum account age of 16/);
  assert.match(privacy, /18-or-over discovery restrictions are separate/);
  const terms = renderLegalPage(legalDocuments.terms, config);
  assert.match(terms, /data-legal-ios-eula/);
  assert(terms.includes(`href="${APPLE_STANDARD_EULA_URL}"`));
  assert.match(terms, /eligibility checks needed to enforce this requirement are not yet in place/);
  assert.doesNotMatch(renderLegalPage(legalDocuments.terms, { ...config, iosEula: null }), /data-legal-ios-eula/);
});
