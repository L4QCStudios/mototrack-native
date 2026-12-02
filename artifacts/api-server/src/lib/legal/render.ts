import { tokens } from "@workspace/mototrack-ui/tokens";
import { APPLE_STANDARD_EULA_URL, type LegalDocument } from "./content";
import type { LegalConfig } from "./config";

const b = tokens.foundation.brand;
const sp = tokens.foundation.space;
const r = tokens.foundation.radii;
const t = tokens.foundation.type;
const c = tokens.foundation.component;
const logo = tokens.foundation.logo;
const dark = tokens.color.dark;
const fonts = (list: readonly string[]) => list.map((f) => (f.includes(" ") ? `"${f}"` : f)).join(", ");

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"'`=]/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

const NAV: { slug: LegalDocument["slug"]; label: string }[] = [
  { slug: "privacy", label: "Privacy Policy" },
  { slug: "terms", label: "Terms of Use" },
  { slug: "support", label: "Support" },
];

const px = (n: number) => `${n}px`;

const CSS = `
:root{color-scheme:dark;--bg:${b.asphalt};--card:${b.garage};--border:${b.border};--fg:${b.chalk};--muted:${b.muted};--primary:${b.orange};--ring:${dark.ring};--warning:${b.warning};
--s1:${sp["1"]};--s2:${sp["2"]};--s3:${sp["3"]};--s4:${sp["4"]};--s6:${sp["6"]};--s8:${sp["8"]};--rc:${r.control};--rcard:${r.card};--rp:${r.pill};
--sans:${fonts(tokens.fontFamily.sans)};--display:${fonts(tokens.fontFamily.serif)};--mono:${fonts(tokens.fontFamily.mono)};--bw:${c.border};--fw:${c["focus-width"]};--fo:${c["focus-offset"]};--touch:${c["touch-min"]}}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;min-height:100dvh;background:var(--bg);color:var(--fg);font-family:var(--sans);font-size:${px(t.body.size)};line-height:${px(t.body.line)};-webkit-text-size-adjust:100%}
a{color:var(--fg);text-decoration-color:var(--primary);text-underline-offset:3px}
a:focus-visible{outline:var(--fw) solid var(--ring);outline-offset:var(--fo);border-radius:var(--s1)}
.skip{position:absolute;left:var(--s4);top:calc(-1 * var(--s8) * 3);background:var(--primary);color:${dark.primaryForeground};padding:var(--s3) var(--s4);border-radius:var(--rc);font-weight:${t.label.weight};z-index:1}
.skip:focus{top:var(--s4)}
.wrap{max-width:${c["preview-width"]};margin:0 auto;padding:0 var(--s4)}
header.top{border-bottom:var(--bw) solid var(--border)}
header.top .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--s3);padding-top:var(--s3);padding-bottom:var(--s3)}
.brand{display:inline-flex;align-items:center;gap:var(--s2);font-family:var(--display);font-weight:${t.h2.weight};font-size:${px(t.h3.size)};text-decoration:none;min-height:var(--touch)}
.brand svg{width:${logo["min-size"]};height:${logo["min-size"]}}
nav ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:var(--s2)}
nav a{display:inline-flex;align-items:center;min-height:var(--touch);padding:0 var(--s4);border:var(--bw) solid var(--border);border-radius:var(--rp);font-size:${px(t.label.size)};font-weight:${t.label.weight};text-decoration:none;color:var(--muted)}
nav a[aria-current=page]{background:var(--fg);color:var(--bg);border-color:var(--fg)}
main{padding:var(--s8) 0}
.layout{display:grid;gap:var(--s6)}
@media(min-width:768px){.layout{grid-template-columns:minmax(0,1fr) ${c["sidebar-width"]};align-items:start}.aside{position:sticky;top:var(--s6)}}
.eyebrow{font-family:var(--mono);font-weight:${t["mono-weight"]};font-size:${px(t.caption.size)};line-height:${px(t.caption.line)};color:var(--muted);margin:0 0 var(--s2)}
h1{font-family:var(--display);font-size:${px(t.h1.size)};line-height:${px(t.h1.line)};font-weight:${t.h1.weight};margin:0 0 var(--s3)}
.lede{color:var(--muted);margin:0 0 var(--s6);max-width:65ch}
.notice{border:var(--bw) solid var(--warning);border-radius:var(--rc);padding:var(--s4);background:var(--card);margin-bottom:var(--s6)}
.notice strong{color:var(--warning);display:block;font-size:${px(t.label.size)};line-height:${px(t.label.line)};font-weight:${t.label.weight};margin-bottom:var(--s1)}
.notice p{margin:0}
.card{background:var(--card);border:var(--bw) solid var(--border);border-radius:var(--rcard);padding:var(--s6)}
section.doc + section.doc{margin-top:var(--s4)}
h2{font-family:var(--display);font-size:${px(t.h2.size)};line-height:${px(t.h2.line)};font-weight:${t.h2.weight};margin:0 0 var(--s3)}
h2 a{text-decoration:none}
section.doc p{margin:0 0 var(--s3);max-width:70ch}
section.doc p:last-child,section.doc ul:last-child{margin-bottom:0}
section.doc ul{margin:0 0 var(--s3);padding-left:var(--s6)}
.aside h2{font-size:${px(t.label.size)};line-height:${px(t.label.line)};font-weight:${t.label.weight};font-family:var(--sans);margin-bottom:var(--s2)}
.aside .card + .card{margin-top:var(--s4)}
.aside .card{padding:var(--s4)}
dl{margin:0;display:grid;gap:var(--s3)}
dt{font-size:${px(t.caption.size)};line-height:${px(t.caption.line)};color:var(--muted)}
dd{margin:0;font-size:${px(t.label.size)};line-height:${px(t.label.line)};overflow-wrap:anywhere}
.unset{color:var(--warning)}
.mono{font-family:var(--mono);font-weight:${t["mono-weight"]}}
.aside ul{margin:0;padding-left:var(--s4);font-size:${px(t.caption.size)};line-height:${px(t.caption.line)};color:var(--muted)}
.aside li + li{margin-top:var(--s2)}
.toc{list-style:none;padding:0 !important}
.toc a{display:inline-block;padding:var(--s1) 0;color:var(--muted)}
footer{border-top:var(--bw) solid var(--border);color:var(--muted);font-size:${px(t.caption.size)};line-height:${px(t.caption.line)}}
footer .wrap{padding-top:var(--s6);padding-bottom:var(--s8)}
footer p{margin:0 0 var(--s2)}
@media(max-width:767px){.card{padding:var(--s4)}h1{font-size:${px(t.h2.size)};line-height:${px(t.h2.line)}}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
@media print{nav,.skip{display:none}}
`.replace(/\n/g, "");

function logoSvg(): string {
  const strokeColor = b.orange;
  return `<svg viewBox="${escapeHtml(logo.viewbox)}" aria-hidden="true" focusable="false"><polyline points="${escapeHtml(logo.points)}" fill="none" stroke="${strokeColor}" stroke-width="${logo.stroke}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${logo["dot-x"]}" cy="${logo["dot-y"]}" r="${logo["dot-radius"]}" fill="${b.chalk}"/></svg>`;
}

function contactBlock(config: LegalConfig): string {
  const publisher = text(config.publisherName as unknown);
  const email = text(config.supportEmail as unknown);
  const validEmail = email && EMAIL.test(email) ? email : null;
  const publisherHtml = publisher
    ? escapeHtml(publisher)
    : `<span class="unset">Not yet confirmed</span>`;
  let contactHtml: string;
  if (validEmail) {
    const href = `mailto:${encodeURIComponent(validEmail).replace(/%40/g, "@")}`;
    contactHtml = `<a href="${escapeHtml(href)}">${escapeHtml(validEmail)}</a>`;
  } else if (email) {
    contactHtml = `<span class="unset">Configured value is not a valid email address and is not shown</span>`;
  } else {
    contactHtml = `<span class="unset">Not yet confirmed. No monitored support contact is published.</span>`;
  }
  const effective = text(config.effectiveDate as unknown);
  const privacyEmail = text(config.privacyEmail as unknown);
  const privacyHtml = privacyEmail && EMAIL.test(privacyEmail)
    ? `<a href="mailto:${escapeHtml(encodeURIComponent(privacyEmail).replace(/%40/g, "@"))}">${escapeHtml(privacyEmail)}</a>`
    : `<span class="unset">Not yet confirmed</span>`;
  return `<section class="card" aria-labelledby="pub-h"><h2 id="pub-h">Publisher and contact</h2><dl>
<div><dt>Publisher</dt><dd data-legal-publisher>${publisherHtml}</dd></div>
<div><dt>Legal operator</dt><dd data-legal-operator>${escapeHtml(config.operatorName)}</dd></div>
<div><dt>Business status</dt><dd>Individual operating under a studio name; no registered company or LLC represented</dd></div>
<div><dt>Support contact</dt><dd data-legal-contact>${contactHtml}</dd></div>
<div><dt>Privacy contact</dt><dd data-legal-privacy-contact>${privacyHtml}</dd></div>
<div><dt>State</dt><dd data-legal-region>${escapeHtml(config.publisherRegion)}</dd></div>
<div><dt>Publisher country</dt><dd data-legal-country>${escapeHtml(config.publisherCountry)}</dd></div>
<div><dt>Intended minimum account age</dt><dd data-legal-minimum-age>${escapeHtml(config.minimumAccountAge)} — enforcement pending</dd></div>
<div><dt>Version</dt><dd class="mono" data-legal-version>${escapeHtml(config.policyVersion)}</dd></div>
<div><dt>Effective date</dt><dd>${effective ? escapeHtml(effective) : `<span class="unset">Not set</span>`}</dd></div>
<div><dt>Status</dt><dd>Draft, not final</dd></div>
</dl></section>`;
}

export function renderLegalPage(document: LegalDocument, config: LegalConfig): string {
  const iosLicense = document.slug === "terms" && config.iosEula === "apple_standard"
    ? `<section class="doc card" aria-labelledby="apple-license-link"><h2 id="apple-license-link">Read the iOS license</h2><p><a href="${APPLE_STANDARD_EULA_URL}" rel="noopener noreferrer" data-legal-ios-eula>Apple standard EULA</a> (Apple-hosted; applies to the selected iOS license).</p></section>`
    : "";
  const nav = NAV.map(
    (n) =>
      `<li><a href="/api/legal/${escapeHtml(n.slug)}"${n.slug === document.slug ? ` aria-current="page"` : ""}>${escapeHtml(n.label)}</a></li>`,
  ).join("");

  const sections = document.sections
    .map((s, i) => {
      const id = `s-${escapeHtml(s.id)}`;
      const paras = s.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
      const bullets = s.bullets?.length ? `<ul>${s.bullets.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : "";
      return `<section class="doc card" id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h"><span class="eyebrow mono">${String(i + 1).padStart(2, "0")} </span>${escapeHtml(s.title)}</h2>${paras}${bullets}</section>`;
    })
    .join("");

  const toc = document.sections
    .map((s) => `<li><a href="#s-${escapeHtml(s.id)}">${escapeHtml(s.title)}</a></li>`)
    .join("");

  const unresolved = (config.unresolved ?? []).map((u) => `<li>${escapeHtml(u)}</li>`).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="${b.asphalt}">
<meta name="description" content="${escapeHtml(document.description)}">
<title>${escapeHtml(document.title)} (Draft) | MotoTrack</title>
<style>${CSS}</style>
</head>
<body data-legal-document="${escapeHtml(document.slug)}" data-legal-status="draft" data-legal-version="${escapeHtml(config.policyVersion)}">
<a class="skip" href="#content">Skip to content</a>
<header class="top" role="banner"><div class="wrap">
<a class="brand" href="/api/legal/support" aria-label="MotoTrack support">${logoSvg()}<span>MotoTrack</span></a>
<nav aria-label="Legal and support"><ul>${nav}</ul></nav>
</div></header>
<main id="content" tabindex="-1"><div class="wrap layout">
<article aria-labelledby="doc-title">
<p class="eyebrow">MotoTrack / ${escapeHtml(document.title)}</p>
<h1 id="doc-title">${escapeHtml(document.title)}</h1>
<p class="lede">${escapeHtml(document.description)}</p>
<div class="notice" role="note" aria-label="Draft notice"><strong>Pre-release draft</strong><p>This English page is general information, not legal advice. Publisher approval and qualified legal review are recommended. It is not a final policy or adopted agreement and has no effective date yet.</p></div>
${sections}
${iosLicense}
</article>
<aside class="aside" aria-label="Document details">
${contactBlock(config)}
<section class="card" aria-labelledby="unres-h"><h2 id="unres-h">Unresolved before release</h2><ul data-legal-unresolved>${unresolved}</ul></section>
<nav class="card" aria-labelledby="toc-h"><h2 id="toc-h">On this page</h2><ul class="toc">${toc}</ul></nav>
</aside>
</div></main>
<footer role="contentinfo"><div class="wrap">
<p>MotoTrack records real routes, bikes and local meetups. It is not a speed competition.</p>
<p>Draft version <span class="mono">${escapeHtml(config.policyVersion)}</span>. Not legal advice.</p>
</div></footer>
</body>
</html>`;
}
