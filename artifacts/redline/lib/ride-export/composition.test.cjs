const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const overlay = { mime_type: 'image/png', filename: 'MotoTrack-strip.png', png_base64: PNG, width: 1, height: 1, route_included: false };
function load(name, ports = {}, globals = {}) {
  const file = path.join(__dirname, name), exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(code + (name === 'use-composer.tsx' ? '\nexports.RasterJob = RasterJob;' : ''), {
    exports, Uint8Array, DataView, atob, btoa, setTimeout, clearTimeout, ...globals,
    require: id => ports[id] ?? (id === 'react-native' ? { Platform: { OS: 'web' } } : id.startsWith('./') ? load(id.slice(2) + '.ts', ports, globals) : (() => { throw Error(id); })()),
  });
  return exports;
}
const plain = obj => JSON.parse(JSON.stringify(obj));
test('all overlay sizes and positions stay within portrait and landscape photos', () => {
  const { overlayFrame } = load('composition.ts');
  for (const [width, height] of [[1920, 1080], [1080, 1920], [300, 300]]) {
    for (const scale of [.5, .7, .9]) for (const x of [.05, .5, .95]) for (const y of [.05, .5, .95]) {
      const f = overlayFrame({ width, height }, { width: 1600, height: 400 }, { x, y, scale });
      assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.width <= width && f.y + f.height <= height);
      assert.equal(f.width / f.height, 4);
    }
  }
  assert.throws(() => overlayFrame({ width: 0, height: 1 }, overlay, { x: 0, y: 0, scale: 1 }));
  assert.throws(() => overlayFrame({ width: 1, height: 1 }, overlay, { x: NaN, y: 0, scale: 1 }));
});
test('composed PNG drops EXIF/XMP/text metadata while retaining the exact pixel chunks', () => {
  const { composedImage } = load('composition.ts');
  const bytes = Buffer.from(PNG, 'base64');
  const chunks = ['eXIf', 'iTXt', 'tEXt'].map(kind => {
    const payload = Buffer.from('GPSLatitude=40;GPSLongitude=-105;private-camera');
    const chunk = Buffer.alloc(payload.length + 12);
    chunk.writeUInt32BE(payload.length); chunk.write(kind, 4); payload.copy(chunk, 8);
    return chunk;
  });
  const withMetadata = Buffer.concat([bytes.subarray(0, 33), ...chunks, bytes.subarray(33)]);
  const result = composedImage(withMetadata.toString('base64'), { width: 1, height: 1 }, overlay);
  assert.deepEqual(Buffer.from(result.png_base64, 'base64'), bytes);
  assert.equal(result.filename, 'MotoTrack-photo.png'); assert.equal(result.mime_type, 'image/png');
  assert.equal(result.route_included, false);
  const broken = Buffer.from(withMetadata); broken.writeUInt32BE(99999999, 33);
  assert.throws(() => composedImage(broken.toString('base64'), { width: 1, height: 1 }, overlay), /incomplete/);
});
test('browser composition draws photo then selected overlay rectangle into a fresh PNG canvas', async () => {
  const calls = [];
  class Image {
    set src(value) { this.value = value; queueMicrotask(() => this.onload?.()); }
  }
  const canvas = { width: 0, height: 0,
    getContext: () => ({ drawImage: (...args) => calls.push(args) }),
    toDataURL: format => { assert.equal(format, 'image/png'); return 'data:image/png;base64,' + PNG; },
  };
  const { usePhotoComposer } = load('use-composer.web.tsx', {}, { Image, document: { createElement: () => canvas } });
  const result = await usePhotoComposer().composePhoto({ uri: 'local-photo', width: 1, height: 1 }, overlay, { x: 1, y: 0, scale: .5 });
  assert.equal(calls[0][0].value, 'local-photo');
  assert.match(calls[1][0].value, /^data:image\/png/);
  assert.deepEqual(calls[1].slice(1), [.5, 0, .5, .5]);
  assert.equal(result.png_base64, PNG);
  assert.equal(canvas.width, 0, 'release the pixel buffer after rendering');
});
test('system picker cancellation does not request permissions or decode anything', async () => {
  let decoded = false;
  const { pickExportPhoto } = load('photo.ts', {
    'expo-image-picker': { launchImageLibraryAsync: async () => ({ canceled: true }), UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' } },
    'expo-image-manipulator': { ImageManipulator: { manipulate: () => { decoded = true; } } },
  });
  assert.equal(await pickExportPhoto(), null); assert.equal(decoded, false);
});
test('picker asks for compatible still images and bounds/re-encodes pixels without requesting EXIF', async () => {
  const calls = [];
  const { pickExportPhoto } = load('photo.ts', {
    'expo-image-picker': { UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' }, launchImageLibraryAsync: async opts => {
      calls.push(['pick', opts]); return { canceled: false, assets: [{ uri: 'local.heic', type: 'image', width: 6000, height: 4000 }] };
    } },
    'expo-image-manipulator': { SaveFormat: { JPEG: 'jpeg' }, ImageManipulator: { manipulate: (uri, opts) => {
      calls.push(['decode', uri, opts]); return { resize: size => calls.push(['resize', size]), release: () => calls.push(['release-context']),
        renderAsync: async () => ({ release: () => calls.push(['release-image']), saveAsync: async opts => {
          calls.push(['save', opts]); return { width: 1920, height: 1280, base64: 'normalized-jpeg', uri: 'data:temporary' };
        } }),
      };
    } } },
  });
  const photo = await pickExportPhoto();
  assert.deepEqual(plain(photo), { width: 1920, height: 1280, uri: 'data:image/jpeg;base64,normalized-jpeg' });
  const opts = calls[0][1]; assert.equal(opts.exif, false); assert.deepEqual(plain(opts.mediaTypes), ['images']);
  assert.equal(opts.preferredAssetRepresentationMode, 'compatible'); assert.equal(opts.allowsEditing, false);
  assert.deepEqual(plain(calls[1]), ['decode', 'local.heic', { maxWidth: 1920, maxHeight: 1920 }]);
  assert.ok(calls.some(c => c[0] === 'release-context')); assert.ok(calls.some(c => c[0] === 'release-image'));
});
test('native renderer waits for both embedded images and requests exact PNG dimensions', async () => {
  const cells = [], effects = []; let i = 0, capture = 0, result;
  const React = { useRef: value => cells[i++] ??= { current: value },
    useState: value => { const index = i++; cells[index] ??= { value }; return [cells[index].value, v => { cells[index].value = v; }]; },
    useEffect: fn => effects.push(fn),
  };
  const { RasterJob } = load('use-composer.tsx', {
    react: React, 'react-native-svg': { __esModule: true, default: 'Svg', Image: 'SvgImage' },
    './snapshot.native': { snapshotSize: photo => ({ width: photo.width, height: photo.height }), prepareSnapshot: async (base64, photo, overlay) => load('composition.ts').composedImage(base64, photo, overlay) },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
  }, { requestAnimationFrame: fn => { fn(); return 1; }, cancelAnimationFrame() {} });
  const job = { photo: { uri: 'local', width: 1, height: 1 }, overlay, placement: { x: .5, y: .5, scale: .9 },
    resolve: image => { result = image; }, reject: error => { throw error; } };
  const render = () => {
    i = 0; const tree = RasterJob({ job }); const svg = tree.props.children[1];
    svg.props.ref.current = { toDataURL: (cb, opts) => { capture++; assert.deepEqual(plain(opts), { width: 1, height: 1 }); cb(PNG); } };
    while (effects.length) effects.shift()();
    return svg.props.children;
  };
  let images = render(); assert.equal(capture, 0);
  images[0].props.onLoad(); images = render(); assert.equal(capture, 0);
  images[1].props.onLoad(); render(); assert.equal(capture, 1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.png_base64, PNG); assert.equal(result.filename, 'MotoTrack-photo.png');
});
test('Android repeats Preview then Save/Share and placement changes without SVG load events on cache hits', async () => {
  let capture = 0;
  const frames = [], cache = new Set();
  const photo = { uri: 'same-photo-for-every-export', width: 1, height: 1 };
  // A fresh mounted raster job per preview/save/share, matching the real hook.
  for (const [id, x] of [[1, .5], [2, .5], [3, .95], [4, .05]]) {
    const cells = [], effects = []; let i = 0, result;
    const React = { useRef: value => cells[i++] ??= { current: value },
      useState: value => { const index = i++; cells[index] ??= { value }; return [cells[index].value, v => { cells[index].value = v; }]; },
      useEffect: (fn, deps) => { const index = i++; if (!cells[index] || deps.some((v, n) => !Object.is(v, cells[index][n]))) {
        cells[index] = deps; effects.push(fn);
      } },
    };
    const { RasterJob } = load('use-composer.tsx', {
      react: React, 'react-native': { Platform: { OS: 'android' }, Image: 'NativeImage', View: 'View' },
      'react-native-svg': { __esModule: true, default: 'Svg', Image: 'SvgImage' },
      './snapshot.native': { snapshotSize: p => ({ width: p.width, height: p.height }), prepareSnapshot: async (b, p, o) => load('composition.ts').composedImage(b, p, o) },
      'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    }, { requestAnimationFrame: fn => { fn(); return 1; }, cancelAnimationFrame() {} });
    const job = { id, photo, overlay, placement: { x, y: .5, scale: .5 }, resolve: image => { result = image; }, reject: error => { throw error; } };
    const render = () => {
      i = 0; const tree = RasterJob({ job }); const svg = tree.props.children[1];
      if (svg) svg.props.ref.current = { toDataURL: cb => {
        capture++; frames.push(svg.props.children[1].props.x); cb(PNG);
      } };
      while (effects.length) effects.shift()();
      return tree;
    };
    let tree = render();
    assert.equal(tree.props.children[1], null, 'do not start SVG loading before bitmaps are ready');
    const loaders = tree.props.children[0].props.children;
    for (const image of loaders) {
      assert.equal(image.props.resizeMethod, 'none', 'keep full-size bitmap-cache keys');
      // Native Image final-load callbacks fire on cache hits too; SVG's do not.
      // Simulate async first decode and immediate cached decode on later jobs.
      if (!cache.has(image.props.source.uri)) await new Promise(resolve => setImmediate(resolve));
      cache.add(image.props.source.uri);
      image.props.onLoad();
    }
    tree = render();
    assert.ok(tree.props.children[1], 'SVG mounts against the ready, pinned cache');
    // Deliberately NEVER invoke either SVG onLoad callback.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(result?.filename, 'MotoTrack-photo.png', `export ${id} completed without SVG cache load events`);
  }
  assert.equal(capture, 4);
  assert.deepEqual(frames, [.25, .25, .475, .025]);
});
test('iOS snapshots compensate for retina density and normalize to exact pixel dimensions', async () => {
  const calls = [];
  const ports = {
    'react-native': { Platform: { OS: 'ios' }, PixelRatio: { get: () => 3 } },
    'expo-image-manipulator': { SaveFormat: { PNG: 'png' }, ImageManipulator: { manipulate: () => ({
      resize: size => calls.push(size), release() {},
      renderAsync: async () => ({ release() {}, saveAsync: async () => ({ base64: PNG }) }),
    }) } },
  };
  const { snapshotSize, prepareSnapshot } = load('snapshot.native.ts', ports);
  assert.deepEqual(plain(snapshotSize({ width: 1280, height: 1920 })), { width: 427, height: 640 });
  const result = await prepareSnapshot(PNG, { width: 1, height: 1 }, overlay);
  assert.deepEqual(plain(calls), [{ width: 1, height: 1 }]);
  assert.equal(result.png_base64, PNG);
});
