const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const fromApp = createRequire(path.resolve('artifacts/redline/package.json'));
const ts = fromApp('typescript');
const babel = fromApp('@babel/core');
const plugin = require('../artifacts/redline/scripts/i18n-plugin.cjs');
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (!path.extname(file)) file += '.ts';
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInThisContext(`(function(require,module,exports){${output}\n})`, { filename: file })(
    value => value.startsWith('.') ? load(path.resolve(path.dirname(file), value)) : fromApp(value), module, module.exports);
  return module.exports;
}
const core = load('lib/i18n/src/index.ts');
const { catalogs } = load('lib/i18n/src/catalogs/index.ts');
test('35 distinct languages, preferred-language fallback and explicit Chinese script', () => {
  assert.equal(core.LANGUAGES.length, 35);
  assert.equal(new Set(core.LANGUAGES.map(x => x.code)).size, 35);
  assert.equal(core.resolveLanguage(['xx-ZZ', 'pt-BR']), 'pt');
  assert.equal(core.resolveLanguage(['zh-TW']), 'zh-Hant');
  assert.equal(core.resolveLanguage(['zh-Hans-HK']), 'zh-Hans');
  assert.equal(core.resolveLanguage(['iw-IL']), 'he');
  assert.equal(core.resolveLanguage(['no-NO']), 'nb');
  assert.equal(core.resolveLanguage(['unsupported']), 'en');
  assert.equal(core.direction('ar'), 'rtl'); assert.equal(core.direction('fr'), 'ltr');
  assert.equal(core.formattingLocale('fr', 'US'), 'fr-US');
  assert.equal(core.formattingLocale('es', '419'), 'es-419');
});
test('catalog coverage and substitution tokens match English in all 35 languages', () => {
  const keys = Object.keys(catalogs.en).sort();
  assert.ok(keys.length > 1000);
  const currentSource = JSON.parse(fs.readFileSync('lib/i18n/catalog-source/en.json', 'utf8'));
  for (const key of Object.keys(currentSource)) assert.ok(Object.prototype.hasOwnProperty.call(catalogs.en, key), `New copy needs translation: ${key}`);
  for (const language of core.LANGUAGES) {
    const catalog = catalogs[language.code];
    assert.ok(catalog, language.code);
    assert.deepEqual(Object.keys(catalog).sort(), keys, language.code);
    for (const key of keys) {
      assert.ok(catalog[key].trim(), `${language.code}: ${key}`);
      assert.deepEqual((catalog[key].match(/\{[A-Za-z]\w*\}/g) ?? []).sort(), (key.match(/\{[A-Za-z]\w*\}/g) ?? []).sort(), `${language.code}: ${key}`);
    }
  }
});
test('substitutions preserve user content and never evaluate markup or code', () => {
  assert.equal(core.interpolate('Hello {name}', { name: '<script>alert(1)</script>' }), 'Hello <script>alert(1)</script>');
  assert.equal(core.interpolate('{missing}'), '{missing}');
  assert.equal(core.translateFromCatalog(catalogs.es, 'Sign in'), 'Iniciar sesión');
});
test('fallbacks ignore object prototypes and numeric keyboards preserve user text elsewhere', () => {
  assert.equal(core.translateFromCatalog({}, 'constructor'), 'constructor');
  assert.equal(core.translateFromCatalog({}, '__proto__'), '__proto__');
  assert.equal(core.normalizeDigits('٢٠٢٦ २०२६ ২০২৬ ２０２６'), '2026 2026 2026 2026');
  assert.equal(core.parseNumber('١٬٢٣٤٫٥', 'en-US'), 1234.5);
});
test('whole sentences can reorder scalar substitutions without stringifying React children', () => {
  const sentence = compile(`function Fixture({ride}) { return <Text>Biggest day: {ride.title}</Text> }`);
  assert.match(sentence, /Biggest day: \{p0\}/);
  assert.match(sentence, /p0: ride\.title \?\? ""/);
  const rich = compile(`function Fixture() { const extra=<Link/>; return <Text>Open {extra}</Text> }`);
  assert.doesNotMatch(rich, /p0: extra/);
  const arithmetic = compile(`function Fixture({count}) { return <Button label={count + 1 + ' new rides'}/> }`);
  assert.match(arithmetic, /p0: count \+ 1/);
  const arrow = compile(`const Fixture=memo(({ride})=><Text>Biggest day: {ride.title}</Text>);`);
  assert.match(arrow, /useMtLocale\(\)/);
  assert.match(arrow, /Biggest day: \{p0\}/);
});
test('compiled UI switches language and units while preserving the saved ride payload', () => {
  let snapshot = { language: 'es', locale: 'es-US', direction: 'ltr', units: 'metric' };
  const writes = [], exports = {};
  const runtime = {
    useLocaleSnapshot: () => snapshot,
    tr: (message, parameters, language) => core.translateFromCatalog(catalogs[language ?? snapshot.language], message, parameters),
    convertDisplayMeasurement: (value, unit, units) => ['mi', 'mph'].includes(unit) ? core.distanceValue(value, units) : value,
    displayMeasurementUnit: (unit, units) => unit === 'mi' ? core.distanceUnit(units) : core.speedUnit(units),
  };
  const code = compile(`export function Fixture({ride}) {
    const payload={distance_mi:ride.distance_mi,title:ride.title};
    return <View><Text>Biggest day: {ride.title}</Text>
      <StatBlock label="Distance" value={fmtNum(ride.distance_mi,1)} unit="mi"/>
      <Button label="Save" onPress={()=>save(payload)}/></View>;
  }`);
  const output = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(output, {
    exports, View: 'View', Text: 'Text', StatBlock: 'StatBlock', Button: 'Button',
    fmtNum: (value, digits, locale) => core.number(value, locale, digits),
    save: payload => writes.push(payload),
    require: name => name === 'react/jsx-runtime' ? { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) } : runtime,
  });
  const ride = { title: 'Public', distance_mi: 0.32647 };
  let children = exports.Fixture({ ride }).props.children;
  assert.ok(children[0].props.children.includes('Public'));
  assert.ok(!children[0].props.children.includes('Biggest day:'));
  assert.equal(children[1].props.unit, 'km');
  assert.equal(children[1].props.value, core.number(ride.distance_mi * 1.609344, 'es-US', 1));
  children[2].props.onPress();
  snapshot = { language: 'ar', locale: 'ar-US', direction: 'rtl', units: 'imperial' };
  children = exports.Fixture({ ride }).props.children;
  assert.match(children[0].props.children, /[\u0600-\u06ff]/);
  assert.ok(children[0].props.children.includes('Public'));
  assert.equal(children[1].props.unit, 'mi');
  children[2].props.onPress();
  for (const payload of writes) {
    assert.equal(payload.title, ride.title);
    assert.equal(payload.distance_mi, ride.distance_mi);
  }
});
test('native catalog access loads only the selected language', () => {
  const exports = {}, reads = [];
  const output = ts.transpileModule(fs.readFileSync('lib/i18n/src/catalogs/native.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(output, { exports, require: name => { reads.push(name); return { default: catalogs[name.slice(2)] }; } });
  assert.equal(Object.keys(exports.catalogs).length, 35);
  assert.deepEqual(reads, []);
  assert.equal(exports.catalogs.ar, catalogs.ar);
  assert.deepEqual(reads, ['./ar']);
});
test('Metro rewrites injected and existing locale imports to functions, not namespace calls', () => {
  const expoConfig = require.resolve('expo/metro-config', { paths: [path.resolve('artifacts/redline')] });
  const { importExportPlugin } = require(require.resolve('metro-transform-plugins', { paths: [expoConfig] }));
  const source = `import {useLocaleSnapshot} from '@/lib/localization/runtime';
    export function Fixture(){const current=useLocaleSnapshot();return <Text>Save</Text>}`;
  const output = babel.transformSync(source, {
    filename: path.resolve('artifacts/redline/components/LocaleFixture.tsx'), configFile: false, babelrc: false,
    plugins: [plugin, [importExportPlugin, { importDefault: '_importDefault', importAll: '_importAll' }]],
    parserOpts: { plugins: ['jsx'] },
  }).code;
  const exports = {};
  const js = ts.transpileModule(output, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(js, { exports, Text: 'Text', require: name => name === 'react/jsx-runtime'
    ? { jsx: (type, props) => ({ type, props }) }
    : { useLocaleSnapshot: () => ({ language: 'es' }), tr: message => catalogs.es[message] } });
  assert.equal(exports.Fixture().props.children, catalogs.es.Save);
});
test('native language declarations and permission resources cover all 35 catalogs', () => {
  const config = JSON.parse(fs.readFileSync('artifacts/redline/app.json', 'utf8')).expo;
  const expected = core.LANGUAGES.map(item => item.code).sort();
  assert.deepEqual(Object.keys(config.locales).sort(), expected);
  const plugin = config.plugins.find(value => Array.isArray(value) && value[0] === 'expo-localization');
  assert.equal(plugin[1].supportsRTL, true);
  assert.deepEqual([...plugin[1].supportedLocales].sort(), expected);
  const { permissionCopy } = load('lib/i18n/src/permission-copy.ts');
  for (const code of expected) {
    const resource = JSON.parse(fs.readFileSync(path.resolve('artifacts/redline', config.locales[code]), 'utf8')).ios;
    for (const [name, message] of Object.entries(permissionCopy)) assert.equal(resource[name], catalogs[code][message]);
  }
});
test('regional numbers, calendar days and reversible measurement conversion', () => {
  assert.equal(core.number(1234.5, 'de-DE', 1), '1.234,5');
  assert.equal(core.parseNumber('1.234,5', 'de-DE'), 1234.5);
  assert.equal(core.parseNumber('١٢٣٫٥', 'ar-EG'), 123.5);
  assert.equal(core.parseNumber('12,34,567.8', 'en-IN'), 1234567.8);
  assert.equal(core.parseNumber('1,2', 'en-US'), null);
  assert.equal(core.parseNumber('NaN', 'en-US'), null);
  assert.equal(core.calendarDate('2026-01-01', 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Pacific/Honolulu' }), '01/01/2026');
  assert.throws(() => core.calendarDate('2026-02-30', 'en-US', {}));
  assert.equal(core.distanceValue(1, 'metric'), 1.609344);
  assert.ok(Math.abs(core.distanceMiles(core.distanceValue(42.456, 'metric'), 'metric') - 42.456) < 1e-10);
});
function compile(source) {
  return babel.transformSync(source, {
    filename: path.resolve('artifacts/redline/components/LocalizationFixture.tsx'),
    babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] }, plugins: [plugin],
  }).code;
}
test('UI compiler preserves mapped React children instead of translating their metadata array', () => {
  const output = compile(`const STATS=[['distance','Distance'],['time','Time']];
    function Fixture(){return <View>{STATS.map(([key,label])=><Chip key={key} label={label}/>)}</View>}`);
  assert.doesNotMatch(output, /mtText\(STATS\.map/);
  assert.match(output, /label=\{\w*mtText\(label/);
  for (const operation of ['filter(x=>x)', 'slice(0,2)']) {
    const list = compile(`const LABELS=['Distance','Time'];function Fixture(){return <View>{LABELS.${operation}}</View>}`);
    assert.doesNotMatch(list, /mtText\(LABELS\.(filter|slice)/);
  }
});
test('UI compiler subscribes before any early return and leaves user content untouched', () => {
  const output = compile(`function Fixture({ride, busy}) { if (busy) return null; return <Heading title="Sign in">{ride.title}</Heading> }`);
  assert.ok(output.indexOf('useMtLocale()') < output.indexOf('if (busy)'));
  assert.match(output, /mtText\("Sign in", \{\}, \w+\.language\)/);
  assert.match(output, /\{ride\.title\}/);
  assert.doesNotMatch(output, /mtText\(ride\.title/);
});
test('unit conversion uses raw measurements before rounding and never API payloads', () => {
  const output = compile(`function Fixture({ride}) { const payload={distance_mi:ride.distance_mi}; return <StatBlock label="Distance" value={fmtNum(ride.distance_mi,1)} unit="mi" /> }`);
  assert.match(output, /fmtNum\(\w*mtMeasure\(ride\.distance_mi, "mi", \w+\.units\), 1, \w+\.locale\)/);
  assert.match(output, /distance_mi: ride\.distance_mi/);
  assert.doesNotMatch(output, /distance_mi: \w*mtMeasure/);
});
test('app-owned metadata never makes an adjacent user-written value translatable', () => {
  const output = compile(`function Fixture({ride}) { const item={label:'Notes',value:ride.title}; return <Text>{item.value}</Text> }`);
  assert.match(output, /\{item\.value\}/);
  assert.doesNotMatch(output, /mtText\(item\.value/);
  const own = compile(`function Fixture() { const item={label:'Ready',value:'Sign in'}; return <Text>{item.value}</Text> }`);
  assert.match(own, /mtText\(item\.value/);
});
test('paired readouts and shared ride-stat arrays convert without changing ride types', () => {
  const output = compile(`function Fixture({mi}) { return <View><Text><Mono>{fmtNum(mi,1)}</Mono><Text style={s.unit}> mi</Text></Text><RideStats stats={[{label:'Distance',value:fmtNum(mi,1),unit:'mi'}]} /></View> }`);
  assert.equal((output.match(/mtMeasure\(mi, "mi"/g) ?? []).length, 2);
  assert.match(output, /mtUnit\("mi"/);
});
