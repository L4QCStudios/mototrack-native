const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function fontHook(load) {
  const state = [], effects = [], cleanups = [];
  let index = 0, dependencies;
  const react = {
    useState(initial) {
      const at = index++;
      if (!(at in state)) state[at] = typeof initial === 'function' ? initial() : initial;
      return [state[at], next => { state[at] = typeof next === 'function' ? next(state[at]) : next; }];
    },
    useEffect(effect, deps) {
      if (!dependencies || deps[0] !== dependencies[0]) {
        cleanups.splice(0).forEach(fn => fn());
        effects.push(effect); dependencies = deps;
      }
    },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname + '/startup-fonts.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: output, require(name) {
    if (name === 'react') return react;
    if (name === 'expo-font') return { isLoaded: () => false, loadAsync: load };
    if (name === '@expo/vector-icons/Feather') return { default: { font: { feather: 'fixture.ttf' } } };
    if (name.endsWith('/use-fonts')) return { useDesignSystemFonts: () => ({ fontsLoaded: true, fontError: null }) };
    throw new Error(name);
  } });
  return () => {
    index = 0;
    const result = output.useStartupFonts();
    effects.splice(0).forEach(effect => { const cleanup = effect(); if (cleanup) cleanups.push(cleanup); });
    return result;
  };
}

test('icon-font startup catches download failure and a retry clears the error', async () => {
  let attempts = 0;
  const render = fontHook(async () => { if (++attempts === 1) throw new Error('Fixture font timeout'); });
  assert.equal(render().ready, false);
  await new Promise(setImmediate);
  let result = render();
  assert.equal(result.error, true);
  assert.equal(result.ready, false);
  result.retry();
  assert.equal(render().error, false);
  await new Promise(setImmediate);
  result = render();
  assert.equal(result.ready, true);
  assert.equal(result.error, false);
  assert.equal(attempts, 2);
});

test('icon-font startup waits for successful loading rather than mounting lazy icons', async () => {
  let complete;
  const render = fontHook(() => new Promise(resolve => { complete = resolve; }));
  assert.equal(render().ready, false);
  complete();
  await new Promise(setImmediate);
  assert.equal(render().ready, true);
});
