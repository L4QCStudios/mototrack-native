/** Generate native permission resources from the same offline catalog source. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = createRequire(path.resolve('artifacts/redline/package.json'))('typescript');
function data(file) {
  const exports = {};
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(output, { exports });
  return exports;
}
const { LANGUAGES } = data('lib/i18n/src/languages.ts');
const { permissionCopy } = data('lib/i18n/src/permission-copy.ts');
for (const { code } of LANGUAGES) {
  const catalog = data(`lib/i18n/src/catalogs/${code}.ts`).default;
  const ios = Object.fromEntries(Object.entries(permissionCopy).map(([key, message]) => {
    if (!Object.prototype.hasOwnProperty.call(catalog, message)) throw Error(`${code}: missing permission translation`);
    return [key, catalog[message]];
  }));
  fs.mkdirSync('artifacts/redline/locales', { recursive: true });
  fs.writeFileSync(`artifacts/redline/locales/${code}.json`, JSON.stringify({ ios }, null, 2) + '\n');
}
console.log(`Generated native permission resources for ${LANGUAGES.length} languages.`);
