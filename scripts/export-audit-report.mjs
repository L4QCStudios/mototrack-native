import { readFile, mkdir, writeFile } from 'node:fs/promises';
const source = await readFile('docs/MOTOTRACK_RELEASE_READINESS.md', 'utf8');
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const inline = value => escape(value).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
const out = [];
let paragraph = [], list = [], listType = '', table = [], code = null;
function flush() {
  if (paragraph.length) { out.push(`<p>${inline(paragraph.join(' '))}</p>`); paragraph = []; }
  if (list.length) { out.push(`<${listType}>${list.map(x => `<li>${inline(x)}</li>`).join('')}</${listType}>`); list = []; listType = ''; }
  if (table.length) {
    const rows = table.map(line => line.trim().slice(1, -1).split('|').map(x => x.trim()));
    out.push(`<div class="table"><table><thead><tr>${rows[0].map(x => `<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.slice(2).map(row => `<tr>${row.map(x => `<td>${inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    table = [];
  }
}
for (const line of source.split('\n')) {
  if (line.startsWith('```')) {
    flush();
    if (code === null) code = [];
    else { out.push(`<pre><code>${escape(code.join('\n'))}</code></pre>`); code = null; }
    continue;
  }
  if (code !== null) { code.push(line); continue; }
  if (!line.trim()) { flush(); continue; }
  if (line.startsWith('|')) { if (!table.length) flush(); table.push(line); continue; }
  if (table.length) flush();
  const heading = /^(#{1,3}) (.+)$/.exec(line);
  if (heading) { flush(); out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`); continue; }
  const item = /^(-|\d+\.) (.+)$/.exec(line);
  if (item) {
    const type = item[1] === '-' ? 'ul' : 'ol';
    if (paragraph.length || (listType && listType !== type)) flush();
    listType = type; list.push(item[2]); continue;
  }
  if (list.length && /^\s+/.test(line)) { list[list.length - 1] += ' ' + line.trim(); continue; }
  if (list.length) flush();
  paragraph.push(line.trim());
}
flush();
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MotoTrack release-readiness audit</title>
<style>body{font:16px/1.6 system-ui,sans-serif;color:#202020;background:#fff;margin:0}main{max-width:1080px;margin:auto;padding:32px 24px 72px}h1{font-size:32px;line-height:1.2}h2{margin-top:40px;border-bottom:1px solid #ddd;padding-bottom:8px}h3{margin-top:28px}li{margin:10px 0}.table{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #ddd;text-align:left;padding:12px;vertical-align:top}th{background:#eee}code{font-size:.9em;overflow-wrap:anywhere}pre{background:#f4f4f4;padding:18px;overflow:auto;white-space:pre-wrap}@media print{main{padding:0}h2,h3{break-after:avoid}tr{break-inside:avoid}}</style>
<main>${out.join('\n')}</main></html>`;
await mkdir('generated-artifacts', { recursive: true });
await writeFile('generated-artifacts/mototrack-release-readiness.html', html);
console.log('Created generated-artifacts/mototrack-release-readiness.html');
