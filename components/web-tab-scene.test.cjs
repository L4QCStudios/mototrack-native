const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

let focused = true;
const exportsObject = {};
const ports = {
  react: {},
  'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
  'react-native': { View: 'View' },
  'expo-router': { useIsFocused: () => focused },
};
const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, 'WebTabScene.tsx'), 'utf8'), {
  fileName: 'WebTabScene.tsx',
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
vm.runInNewContext(code, {
  exports: exportsObject,
  require(name) {
    if (!(name in ports)) throw Error('Unexpected tab-scene dependency: ' + name);
    return ports[name];
  },
});

test('only the focused web tab is visible and exposed to accessibility', () => {
  const children = { preservedScreenState: true };
  for (const isFocused of [true, false, true]) {
    focused = isFocused;
    const tree = exportsObject.WebTabScene({ children });
    assert.equal(tree.props.style.flex, 1);
    assert.equal(tree.props.style.display, isFocused ? 'flex' : 'none');
    assert.equal(tree.props.accessibilityElementsHidden, !isFocused);
    assert.equal(tree.props.children, children, 'switching tabs must preserve the mounted screen');
  }
});
