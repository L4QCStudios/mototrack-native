const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Isolated effect/animation ports; these tests do not claim device rendering.
function launch({ reduced = false, state = 'active', platform = 'web', element = null } = {}) {
  const effects = [], updates = [], timers = new Map(), animations = [], listeners = new Set();
  const config = {};
  const compile = file => ts.transpileModule(readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(compile('../lib/startup-config.ts'), { exports: config });
  const jsx = (type, props) => ({ type, props });
  const react = {
    useState: value => [value, next => updates.push(next)],
    useRef: value => ({ current: value }),
    useEffect: effect => effects.push(effect),
  };
  const appState = { currentState: state, addEventListener(_name, handler) {
    listeners.add(handler); return { remove: () => listeners.delete(handler) };
  } };
  const animated = {
    View: 'AnimatedView',
    Value: class { setValue() {} interpolate() { return 1; } },
    timing: (_value, options) => options, delay: duration => ({ duration }),
    sequence(steps) {
      const animation = { steps, start(callback) { this.callback = callback; },
        stop() { this.callback?.({ finished: false }); }, complete() { this.callback({ finished: true }); } };
      animations.push(animation); return animation;
    },
  };
  const exports = {};
  vm.runInNewContext(compile('startup.tsx'), {
    exports,
    require(name) {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name === 'react-native') return { Animated: animated, AppState: appState,
        Easing: { out: () => 0, in: () => 0 }, Platform: { OS: platform }, StyleSheet: { absoluteFill: {} }, View: 'View' };
      if (name === '@/lib/startup-config') return config;
      if (name.endsWith('/logo')) return { Logo: 'Logo' };
      if (name.endsWith('/loading')) return { Spinner: 'Spinner', useReducedMotion: () => reduced };
      if (name.endsWith('/theme')) return { C: { asphalt: 'brand-background' }, space: { 3: 12, 8: 32 } };
      throw new Error('Unexpected startup dependency: ' + name);
    },
    document: { getElementById: id => id === config.BOOT_PLACEHOLDER_ID ? element : null },
    setTimeout(callback, delay) { const id = timers.size + 1; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id),
  });
  const runEffects = () => {
    const cleanups = effects.splice(0).map(effect => effect()).filter(fn => typeof fn === 'function');
    return () => cleanups.forEach(cleanup => cleanup());
  };
  return { exports, effects, updates, timers, animations, listeners, runEffects };
}

test('browser handoff waits for layout, releases input and removes its placeholder once', () => {
  let removed = false;
  const element = { dataset: {}, style: {}, remove() { removed = true; } };
  const h = launch({ element });
  assert.equal(h.timers.size, 0);
  h.exports.handOffBootPlaceholder(); h.exports.handOffBootPlaceholder();
  assert.equal(element.style.opacity, '0');
  assert.equal(element.style.pointerEvents, 'none');
  assert.equal(h.timers.size, 1);
  assert.equal(removed, false);
  const timer = [...h.timers.values()][0];
  assert.equal(timer.delay, h.exports.STARTUP_EXIT_MS);
  timer.callback(); assert.equal(removed, true);
});
test('native and missing-placeholder handoffs are harmless', () => {
  for (const platform of ['ios', 'android', 'web']) {
    const h = launch({ platform });
    h.exports.handOffBootPlaceholder(); assert.equal(h.timers.size, 0);
  }
});
test('cold launch finishes under one second and does not replay on remount', () => {
  const h = launch();
  const view = h.exports.StartupOverlay();
  assert.equal(view.props.pointerEvents, 'auto');
  h.runEffects();
  assert.ok(h.animations[0].steps.reduce((sum, step) => sum + step.duration, 0) < 1000);
  h.animations[0].complete();
  assert.deepEqual(h.updates, [false]);
  assert.equal(h.exports.StartupOverlay(), null);
});
test('unmount stops animation and listeners without a late state update', () => {
  const h = launch(); h.exports.StartupOverlay();
  const cleanup = h.runEffects();
  cleanup(); h.animations[0].complete();
  assert.equal(h.listeners.size, 0);
  assert.deepEqual(h.updates, []);
});
test('backgrounding clears the intro instead of leaving a blocked screen', () => {
  const h = launch(); h.exports.StartupOverlay(); h.runEffects();
  [...h.listeners][0]('background');
  assert.deepEqual(h.updates, [false]);
});
test('reduced motion and background launches have no animation or forced hold', () => {
  const reduced = launch({ reduced: true });
  reduced.exports.StartupOverlay(); reduced.runEffects();
  assert.equal(reduced.animations.length, 0);
  const timer = [...reduced.timers.values()][0];
  assert.equal(timer.delay, 0); timer.callback();
  assert.deepEqual(reduced.updates, [false]);
  const hidden = launch({ state: 'background' });
  hidden.exports.StartupOverlay(); hidden.runEffects();
  assert.equal(hidden.animations.length, 0);
  assert.deepEqual(hidden.updates, [false]);
});
test('branded loading stops its spinner when backgrounded and unsubscribes', () => {
  const h = launch({ state: 'background' });
  const view = h.exports.BrandedLoading({ label: 'Opening MotoTrack' });
  assert.equal(view.props.children[1], null);
  const cleanup = h.runEffects();
  [...h.listeners][0]('active');
  assert.deepEqual(h.updates, [true]);
  cleanup(); assert.equal(h.listeners.size, 0);
});
test('web bootstrap injection, font-error fall-through and provider mounting remain intact', () => {
  const html = readFileSync(path.join(__dirname, '../app/+html.tsx'), 'utf8');
  for (const name of ['htmlAttributes', 'bodyAttributes', 'headNodes', 'bodyNodes'])
    assert.ok(html.includes(name));
  assert.ok(html.indexOf('{children}') < html.indexOf('<div id={BOOT_PLACEHOLDER_ID}'));
  assert.ok(html.includes('prefers-reduced-motion:reduce'));
  const root = readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8');
  assert.ok(root.includes('if (!fonts.ready) return <BrandedLoading'));
  assert.ok(root.includes('startup-font-retry'));
  assert.ok(root.indexOf('</ErrorBoundary>') < root.indexOf('<StartupOverlay '));
  assert.ok(root.includes('void queryClient.cancelQueries()'));
  assert.ok(root.includes('queryClient.clear()'));
  assert.ok(root.includes('export function SuspenseFallback()'));
});
