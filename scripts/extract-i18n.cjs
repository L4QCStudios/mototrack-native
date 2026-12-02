/** Uses the exact build visitor, so catalog extraction cannot drift from UI compilation. */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const fromApp = createRequire(path.resolve('artifacts/redline/package.json'));
const babel = fromApp('@babel/core');
const plugin = require('../artifacts/redline/scripts/i18n-plugin.cjs');
const root = path.resolve('artifacts/redline');
const messages = new Map();
const displayEnums = new Set(['public', 'crew', 'private', 'recording', 'paused', 'idle', 'saved', 'pending', 'accepted', 'confirmed', 'finished', 'complete', 'ready', 'error', 'checking']);
function add(message, file) {
  const files = messages.get(message) ?? new Set();
  files.add(path.relative(process.cwd(), file)); messages.set(message, files);
}
function feedback(source, file) {
  const ast = babel.parseSync(source, { filename: file, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] } });
  const usable = text => text.length <= 1600 && /[A-Za-z]{2}/.test(text) &&
    !/^\s*(?:SET LOCAL|GROUP BY)\b/.test(text) &&
    !/^\(?CASE WHEN\b/.test(text) &&
    !/^\{p\d+\} AS "\{p\d+\}",$/.test(text) &&
    !/^\s*<[!/A-Za-z]/.test(text) &&
    !/^[Mm][\d{][\s\S]*[HhVvLlZz]/.test(text) &&
    (/\s/.test(text) || /^[A-Z][a-z]+$/.test(text) || displayEnums.has(text)) &&
    !/(?:\b(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|RETURNING|JOIN|EXISTS)\b[\s\S]*\b(?:FROM|INTO|SET|TABLE|WHERE|VALUES|ON)\b)/.test(text) &&
    !/(?:https?:\/\/|@workspace\/|font-family:|\$\d|created_by_id|owner_id\s*=)/i.test(text);
  babel.traverse(ast, {
    StringLiteral(p) {
      if (p.parentPath.isImportDeclaration() || p.parentPath.isExportDeclaration()) return;
      // This bank is already localized and interpolated directly, not looked up
      // in the English UI catalog. Re-extracting it translates every language again.
      if (file.endsWith(path.join('social', 'ride-notifications.ts')) &&
        p.findParent(parent => parent.isVariableDeclarator() &&
          parent.node.id.type === 'Identifier' && parent.node.id.name.startsWith('rideNotification'))) return;
      if (usable(p.node.value)) add(p.node.value, file);
    },
    TemplateLiteral(p) {
      const text = p.node.quasis.map((part, index) => (part.value.cooked ?? part.value.raw) + (index < p.node.expressions.length ? `{p${index}}` : '')).join('');
      if (usable(text)) add(text, file);
    },
    JSXText(p) { const text = p.node.value.trim(); if (usable(text)) add(text, file); },
  });
}
function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.expo', 'dist', 'scripts', 'assets', 'public', 'server'].includes(item.name)) continue;
    const file = path.join(dir, item.name);
    if (item.isDirectory()) walk(file);
    else if (/\.(tsx?|jsx?)$/.test(item.name) && !/\.test\.|\.d\.ts$/.test(item.name)) {
      const source = fs.readFileSync(file, 'utf8');
      const result = babel.transformSync(source, {
        filename: file, babelrc: false, configFile: false, code: false,
        parserOpts: { plugins: ['typescript', 'jsx'] },
        plugins: [[plugin, { extractOnly: true }]],
      });
      for (const key of result.metadata.mototrackMessages ?? []) {
        const files = messages.get(key) ?? new Set();
        files.add(path.relative(root, file)); messages.set(key, files);
      }
      // Include feedback, enum labels and data-driven copy. These remain raw
      // identifiers in storage; their presentation sites opt into translation.
      feedback(source, file);
    }
  }
}
walk(root);
function feedbackTree(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'testing') feedbackTree(file);
    }
    // Legal documents are explicitly English-only review drafts, not UI messages.
    // Do not machine-translate unapproved agreements as if they were app labels.
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.|\.d\.ts$/.test(entry.name)
      && !entry.name.endsWith('-worker.ts')
      // Operational recovery code has no rider-facing feedback.
      && !file.endsWith(path.join('rewarded-ads', 'recovery.ts'))
      && !file.includes(path.join('lib', 'legal') + path.sep)) feedback(fs.readFileSync(file, 'utf8'), file);
  }
}
feedbackTree(path.resolve('artifacts/api-server/src'));
feedbackTree(path.resolve('artifacts/mototrack-ui/src/components/native'));
feedback(fs.readFileSync('lib/i18n/src/notification-copy.ts', 'utf8'), path.resolve('lib/i18n/src/notification-copy.ts'));
feedback(fs.readFileSync('lib/i18n/src/permission-copy.ts', 'utf8'), path.resolve('lib/i18n/src/permission-copy.ts'));
fs.mkdirSync('lib/i18n/catalog-source', { recursive: true });
const sorted = [...messages].sort(([a], [b]) => a.localeCompare(b, 'en'));
fs.writeFileSync('lib/i18n/catalog-source/en.json', JSON.stringify(Object.fromEntries(sorted.map(([key]) => [key, key])), null, 2) + '\n');
fs.writeFileSync('lib/i18n/catalog-source/references.json', JSON.stringify(Object.fromEntries(sorted.map(([key, files]) => [key, [...files].sort()])), null, 2) + '\n');
console.log(`Extracted ${messages.size} literal UI messages from MotoTrack. Dynamic copy is audited separately.`);
