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
    value => value === '@workspace/i18n' ? load('lib/i18n/src/index.ts') :
      value === '@workspace/i18n/catalogs' ? load('lib/i18n/src/catalogs/index.ts') :
      value.startsWith('.') ? load(path.resolve(path.dirname(file), value)) : fromApp(value), module, module.exports);
  return module.exports;
}
const core = load('lib/i18n/src/index.ts');
const { catalogs } = load('lib/i18n/src/catalogs/index.ts');
const { pluralCatalogs } = load('lib/i18n/src/catalogs/plurals.ts');
test('all 35 plural catalogs cover every key, cardinal category and safe substitution', () => {
  const keys = ['events', 'eventsTomorrow', 'members', 'riders', 'rides'];
  assert.deepEqual(Object.keys(pluralCatalogs).sort(), core.LANGUAGES.map(x => x.code).sort());
  for (const { code } of core.LANGUAGES) {
    assert.deepEqual(Object.keys(pluralCatalogs[code]).sort(), keys, code);
    const categories = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    for (const key of keys) {
      const forms = pluralCatalogs[code][key];
      for (const category of categories) {
        assert.equal(typeof forms[category], 'string', `${code}.${key}.${category}`);
        assert.ok(forms[category].trim());
        // Arabic duals express "two" in the word itself, without a redundant numeral.
        assert.deepEqual(forms[category].match(/\{[^}]*\}/g) ?? [],
          code === 'ar' && category === 'two' ? [] : ['{count}'], `${code}.${key}.${category}`);
      }
      for (const count of [0, 1, 2, 3, 5, 11, 21, 22, 101, 1000, 1000000, 1.5]) {
        const output = core.translatePlural(key, count, code);
        if (!(code === 'ar' && count === 2)) assert.ok(
          output.includes(new Intl.NumberFormat(code, { maximumFractionDigits: 20 }).format(count)), `${code}.${key}.${count}`);
        assert.doesNotMatch(output, /\{count\}/);
      }
    }
  }
});
test('zero, one, two, larger and fractional counts use every English, Arabic, Russian, Polish and Japanese category', () => {
  const fixtures = {
    en: [[0, 'other', '0 rides'], [1, 'one', '1 ride'], [2, 'other', '2 rides'], [1234, 'other', '1,234 rides']],
    ar: [[0, 'zero', '٠ رحلات'], [1, 'one', '١ رحلة'], [2, 'two', 'رحلتان'], [3, 'few', '٣ رحلات'],
      [11, 'many', '١١ رحلة'], [100, 'other', '١٠٠ رحلة']],
    ru: [[0, 'many', '0 поездок'], [1, 'one', '1 поездка'], [2, 'few', '2 поездки'],
      [5, 'many', '5 поездок'], [11, 'many', '11 поездок'], [21, 'one', '21 поездка'], [22, 'few', '22 поездки'], [1.5, 'other', '1,5 поездки']],
    pl: [[0, 'many', '0 przejazdów'], [1, 'one', '1 przejazd'], [2, 'few', '2 przejazdy'],
      [5, 'many', '5 przejazdów'], [12, 'many', '12 przejazdów'], [22, 'few', '22 przejazdy'], [1.5, 'other', '1,5 przejazdu']],
    ja: [[0, 'other', '0回のライド'], [1, 'other', '1回のライド'], [2, 'other', '2回のライド'], [1234, 'other', '1,234回のライド']],
  };
  for (const [language, samples] of Object.entries(fixtures)) {
    const seen = new Set();
    for (const [count, category, expected] of samples) {
      assert.equal(new Intl.PluralRules(language).select(count), category);
      seen.add(category);
      assert.equal(core.translatePlural('rides', count, language, {}, language === 'ar' ? 'ar-EG' : language), expected);
    }
    assert.deepEqual([...seen].sort(), new Intl.PluralRules(language).resolvedOptions().pluralCategories.sort());
  }
  assert.equal(core.translatePlural('riders', 2, 'ar', {}, 'ar-EG'), 'راكبان');
  assert.equal(core.translatePlural('events', 1234, 'en', {}, 'en-IN-u-nu-deva'), '१,२३४ events');
});
test('plural fallback, reserved count and nonrecursive substitutions never reinterpret rider content', () => {
  assert.equal(core.pluralFromCatalog({ rides: { other: 'Total {count}' } }, 'rides', 1, 'en'), 'Total 1');
  // English fallback must use English rules, even when Russian selects `one` for 21.
  assert.equal(core.pluralFromCatalog({}, 'rides', 21, 'ru'), '21 rides');
  assert.equal(core.translatePlural('rides', 1, 'en', { count: '999' }), '1 ride');
  for (const key of ['constructor', '__proto__', 'missing']) {
    assert.throws(() => core.pluralFromCatalog({}, key, 1, 'en'), /Unknown or invalid/);
  }
  assert.equal(core.pluralFromCatalog({ rides: { other: '{name}: {count} / {missing}' } },
    'rides', 2, 'ar-EG', { name: 'Ride {count} <script>$&</script>' }),
    'Ride {count} <script>$&</script>: ٢ / {missing}');
  for (const value of [-1, NaN, Infinity, -Infinity, '2', null, undefined]) {
    assert.throws(() => core.translatePlural('rides', value, 'en'), /finite nonnegative/);
  }
  assert.equal(core.translateFromCatalog({ '{count} rides': 'Rides: {count}' }, '{count} rides', { count: 1 }), 'Rides: 1');
});
test('event reminder titles use an explicit single event without changing rider-authored text', () => {
  const { eventNotificationTitle } = load('artifacts/api-server/src/lib/ride-reminders/localization.ts');
  for (const language of ['en', 'ar', 'ru', 'pl', 'ja']) {
    assert.equal(eventNotificationTitle(language, language), core.translatePlural('eventsTomorrow', 1, language));
  }
  assert.equal(eventNotificationTitle('en', 'en-US'), '1 event tomorrow');
  assert.equal(eventNotificationTitle('ar-EG', 'ar-EG'), 'غدًا: ١ فعالية');
  const title = 'Public {count} <b>Ride</b>';
  assert.equal(core.translateFromCatalog(catalogs.en, core.notificationCopy.eventUntimed, { title }),
    `You're going tomorrow: ${title}. Open the event for details.`);
});
test('opt-in count calls react to locale changes under the production visitor and Metro import transform', () => {
  const expoConfig = require.resolve('expo/metro-config', { paths: [path.resolve('artifacts/redline')] });
  const { importExportPlugin } = require(require.resolve('metro-transform-plugins', { paths: [expoConfig] }));
  const source = `import {trCount} from '@/lib/localization/runtime';
    export function Fixture({ride, count, busy}) {
      if(busy) return null;
      return <View><Text>{trCount('rides',count)}</Text><Text>{ride.title}</Text>
        <Button label={trCount('members',count)}/><Text>Save</Text></View>;
    }`;
  const compiled = babel.transformSync(source, {
    filename: path.resolve('artifacts/redline/components/LocaleFixture.tsx'), configFile: false, babelrc: false,
    plugins: [plugin, [importExportPlugin, { importDefault: '_importDefault', importAll: '_importAll' }]],
    parserOpts: { plugins: ['jsx'] },
  }).code;
  assert.ok(compiled.indexOf('useLocaleSnapshot') < compiled.indexOf('if (busy)'));
  assert.doesNotMatch(compiled, /mtText\("rides"/);
  const exports = {};
  const js = ts.transpileModule(compiled, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  let snapshot = { language: 'en', locale: 'en-US' };
  vm.runInNewContext(js, { exports, Text: 'Text', View: 'View', Button: 'Button',
    require: name => name === 'react/jsx-runtime'
      ? { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
      : { useLocaleSnapshot: () => snapshot,
        tr: (message, parameters, language) => core.translateFromCatalog(catalogs[language], message, parameters),
        trCount: (key, count, parameters, current) => {
          assert.equal(current, snapshot); // The compiler must expose the reactive dependency.
          return core.translatePlural(key, count, current.language, parameters, current.locale);
        } },
  });
  const ride = { title: 'Public {count}', distance_mi: 0.123456 };
  for (const language of ['en', 'ar', 'ru', 'pl', 'ja']) {
    snapshot = { language, locale: language };
    for (const count of [0, 1, 2, 5, 21, 100]) {
      const children = exports.Fixture({ ride, count }).props.children;
      assert.equal(children[0].props.children, core.translatePlural('rides', count, language));
      assert.equal(children[1].props.children, ride.title);
      assert.equal(children[2].props.label, core.translatePlural('members', count, language));
      assert.equal(children[3].props.children, core.translateFromCatalog(catalogs[language], 'Save'));
    }
  }
  assert.equal(ride.distance_mi, 0.123456);
  // A numeric substitution alone remains the existing simple-template API.
  const simple = compile(`function Fixture({count}){return <Text>{count} rides</Text>}`);
  assert.match(simple, /mtText\("rides"/);
  assert.doesNotMatch(simple, /trCount/);
});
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

test('public legal URLs target only known HTTPS documents without account or session data', () => {
  const { legalDocumentUrl, APPLE_EULA_URL } = load('artifacts/redline/lib/legal-links.ts');
  for (const origin of ['https://api.fixture.invalid', 'https://web.fixture.invalid/']) {
    for (const slug of ['privacy', 'terms', 'support']) {
      const url = new URL(legalDocumentUrl(slug, origin));
      assert.equal(url.origin, new URL(origin).origin);
      assert.equal(url.pathname, '/api/legal/' + slug);
      assert.equal(url.search + url.hash + url.username + url.password, '');
    }
  }
  for (const origin of ['', 'http://api.fixture.invalid', 'javascript:alert(1)', 'https://user:pass@api.fixture.invalid',
    'https://api.fixture.invalid/path', 'https://api.fixture.invalid/?token=fixture', 'https://api.fixture.invalid/#fixture']) {
    assert.throws(() => legalDocumentUrl('privacy', origin));
  }
  for (const slug of ['../private', '__proto__', 'privacy?token=fixture'])
    assert.throws(() => legalDocumentUrl(slug, 'https://api.fixture.invalid'));
  assert.equal(APPLE_EULA_URL, 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/');
});

test('compiled legal controls open correct public links on web, iOS and Android and surface failures', async () => {
  const expoConfig = require.resolve('expo/metro-config', { paths: [path.resolve('artifacts/redline')] });
  const { importExportPlugin } = require(require.resolve('metro-transform-plugins', { paths: [expoConfig] }));
  const filename = path.resolve('artifacts/redline/components/LegalLinks.tsx');
  const compiled = babel.transformSync(fs.readFileSync(filename, 'utf8'), {
    filename, configFile: false, babelrc: false, parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [plugin, [importExportPlugin, { importDefault: '_importDefault', importAll: '_importAll' }]],
  }).code;
  const js = ts.transpileModule(compiled, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  for (const os of ['web', 'ios', 'android']) {
    let failed = false, rejectOpen = false, language = 'en';
    const opened = [], exports = {};
    const resolve = name => {
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name === 'react') return { __esModule: true, default: {}, useState: () => [failed, value => { failed = value; }] };
      if (name === 'react-native') return { Platform: { OS: os }, Linking: {
        openURL: async url => { if (rejectOpen) throw Error('Fixture failure'); opened.push(url); },
      } };
      if (name === '@/lib/legal-links') return load('artifacts/redline/lib/legal-links.ts');
      if (name === '@/lib/localization/runtime') return {
        useLocaleSnapshot: () => ({ language, locale: language, units: 'imperial' }),
        tr: (message, parameters, current = language) => core.translateFromCatalog(catalogs[current], message, parameters),
      };
      if (name.startsWith('@workspace/mototrack-ui/')) return {
        Button: 'Button', Panel: 'Panel', Message: 'Message', Body: 'Body', Caps: 'Caps', space: { 2: 8 },
      };
      throw Error('Unexpected legal-control import: ' + name);
    };
    const imported = value => typeof value === 'string' ? resolve(value) : value;
    vm.runInNewContext(js, { exports, require: resolve,
      _importDefault: value => { const result = imported(value); return result.__esModule ? result.default : result; },
      _importAll: imported, window: { location: { origin: 'https://web.fixture.invalid' } },
      process: { env: { EXPO_PUBLIC_DOMAIN: 'api.fixture.invalid' } },
    });
    const children = () => exports.LegalLinks({}).props.children;
    const buttons = children().filter(child => child.type === 'Button');
    assert.equal(buttons.length, 4);
    for (const button of buttons) { button.props.onPress(); await new Promise(setImmediate); }
    const origin = os === 'web' ? 'https://web.fixture.invalid' : 'https://api.fixture.invalid';
    assert.deepEqual(opened, ['privacy', 'terms', 'support'].map(slug => origin + '/api/legal/' + slug)
      .concat('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'));
    language = 'ja';
    assert.equal(children().find(child => child.props.testID === 'legal-privacy').props.label,
      core.translateFromCatalog(catalogs.ja, 'Privacy Policy'));
    rejectOpen = true;
    children().find(child => child.props.testID === 'legal-support').props.onPress();
    await new Promise(setImmediate);
    assert.equal(children().find(child => child.type === 'Message').props.text,
      core.translateFromCatalog(catalogs.ja, 'Unable to open this link. Please try again.'));
  }
});
