const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');
const jsx = (type, props) => ({ type, props: props || {} });
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'app/mfa.tsx');
const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const manage = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'Manage');
// Deliberately fictional setup data, never an actual account's authenticator key.
const fixture = { secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/MotoTrack%3Aaudit%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=MotoTrack' };
function evaluate(text, filename, modules, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(text, { fileName: filename,
    compilerOptions: { allowJs: true, esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, queueMicrotask, ...globals, require(name) {
    if (name in modules) return modules[name];
    throw new Error('Unexpected dependency in authenticator QR test: ' + name);
  } }, { filename });
  return exports;
}
function walk(node) {
  if (!node) return [];
  if (Array.isArray(node)) return node.flatMap(walk);
  return typeof node === 'object' ? [node, ...walk(node.props?.children)] : [];
}
function harness(result = fixture) {
  const cells = []; let cursor = 0;
  const h = { copied: [], created: 0 };
  const globals = {
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = value; }]; },
    useUser: () => ({ user: { totpEnabled: false, async createTOTP() { h.created++; return result; } } }),
    QRCode: 'LocalQRCode', AuthShell: 'AuthShell', View: 'View', Text: 'Text',
    Caps: 'Caps', Body: 'Body', Mono: 'Mono', Button: 'Button', Field: 'Field', Message: 'Message',
    C: { asphalt: 'ink', chalk: 'paper' }, M: { mapHeight: 240 }, T: { h3: { size: 20 } }, s: {}, space: {},
    success() {}, warn() {}, clerkMsg: () => 'Authentication error',
    Clipboard: { async setStringAsync(value) { h.copied.push(value); } },
    // Any accidental remote rendering must fail, not quietly succeed in a stub.
    Image() { throw new Error('No remote QR images allowed'); },
    qrUrl() { throw new Error('No external QR services allowed'); },
    fetch() { throw new Error('No network requests allowed from QR generation'); },
  };
  const { Manage } = evaluate('export ' + manage.getText(source), file,
    { 'react/jsx-runtime': { jsx, jsxs: jsx } }, globals);
  h.render = () => { cursor = 0; return walk(Manage()); };
  h.find = predicate => h.render().find(predicate)?.props;
  return h;
}
function localRenderer() {
  const entry = require.resolve('react-native-qrcode-svg');
  const qrRoot = path.dirname(entry), req = createRequire(entry);
  const encoded = [];
  const realEncoder = req('qrcode');
  const matrix = evaluate(fs.readFileSync(path.join(qrRoot, 'src/genMatrix.js'), 'utf8'), 'genMatrix.js', {
    qrcode: { ...realEncoder, create(value, options) { encoded.push(value); return realEncoder.create(value, options); } },
  }).default;
  const geometry = evaluate(fs.readFileSync(path.join(qrRoot, 'src/transformMatrixIntoPath.js'), 'utf8'), 'transformMatrixIntoPath.js', {}).default;
  const svg = Object.fromEntries(['Defs', 'G', 'Path', 'Rect', 'Image', 'ClipPath', 'LinearGradient', 'Stop'].map(n => [n, n]));
  const render = evaluate(fs.readFileSync(path.join(qrRoot, 'src/index.js'), 'utf8'), 'QRCode.jsx', {
    react: { useMemo: fn => fn(), useId: () => 'audit' },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native-svg': { __esModule: true, default: 'Svg', ...svg },
    './genMatrix': { __esModule: true, default: matrix },
    './transformMatrixIntoPath': { __esModule: true, default: geometry },
    './LogoSVG': { __esModule: true, default: 'LogoSVG' },
  }, { fetch() { throw new Error('QR generation must remain local'); } }).default;
  return { render, encoded };
}
test('authenticator setup keeps the URI in the local renderer and retains manual key copying', async () => {
  const h = harness();
  await h.find(n => n.props?.testID === 'totp-setup').onPress();
  assert.equal(h.created, 1);
  assert.equal(h.find(n => n.props?.testID === 'totp-qr').value, fixture.uri);
  assert.ok(h.render().some(n => n.type === 'Mono' && n.props.children === fixture.secret));
  await h.find(n => n.props?.label === 'Copy key').onPress();
  assert.deepEqual(h.copied, [fixture.secret]);
  assert.ok(!h.render().some(n => n.props?.source || n.props?.href));
});
test('the installed QR renderer generates real SVG paths without remote image sources', async () => {
  const h = harness(), local = localRenderer();
  await h.find(n => n.props?.testID === 'totp-setup').onPress();
  const props = h.find(n => n.props?.testID === 'totp-qr');
  const nodes = walk(local.render(props));
  assert.deepEqual(local.encoded, [fixture.uri]);
  assert.ok(nodes.some(n => n.type === 'Path' && n.props.d.length > 100));
  assert.ok(!nodes.some(n => n.type === 'Image' || n.props?.href || n.props?.source));
  assert.equal(nodes.find(n => n.type === 'Svg').props.width, 240);
  assert.ok(props.quietZone >= props.size * 4 / 21);
});
test('QR encoding failure shows a generic error and leaves manual setup usable', async () => {
  const h = harness({ secret: fixture.secret, uri: 'otpauth://totp/' + 'A'.repeat(30000) }), local = localRenderer();
  await h.find(n => n.props?.testID === 'totp-setup').onPress();
  assert.equal(local.render(h.find(n => n.props?.testID === 'totp-qr')), null);
  await new Promise(resolve => queueMicrotask(resolve));
  assert.equal(h.find(n => n.type === 'Message').text, 'QR code unavailable. Enter the setup key below.');
  await h.find(n => n.props?.label === 'Copy key').onPress();
  assert.deepEqual(h.copied, [fixture.secret]);
});
