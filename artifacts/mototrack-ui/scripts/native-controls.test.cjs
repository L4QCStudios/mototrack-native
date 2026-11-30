// Run the real TSX controls with React + React Native Web, not mocked hooks or
// copied implementations. No server, account, database or browser is required.
const { buildSync } = require("esbuild");
const { JSDOM } = require("jsdom");
const Module = require("node:module");
const path = require("node:path");

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "http://native-controls.invalid/",
  pretendToBeVisual: true,
});
for (const key of ["window", "document", "navigator", "ShadowRoot", "HTMLElement", "HTMLInputElement",
  "HTMLTextAreaElement", "Node", "Event", "MouseEvent", "KeyboardEvent", "FocusEvent"]) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
}
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// JSDOM has no layout engine. ScrollView subscribes to resize notifications,
// but these checks inspect CSS minimums, not physical layout or scrolling.
dom.window.ResizeObserver = globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const filename = path.join(__dirname, "native-controls.compiled.cjs");
const result = buildSync({
  entryPoints: [path.join(__dirname, "tests/native-controls.tsx")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  packages: "external",
  // Only platform/device services are substituted. Controls, theme, tokens,
  // localization, typography, React and RN Web's Pressable/TextInput are real.
  alias: {
    "react-native": "react-native-web",
    "@expo/vector-icons": path.join(__dirname, "tests/device-ports.cjs"),
    "expo-haptics": path.join(__dirname, "tests/device-ports.cjs"),
  },
});
const compiled = new Module(filename, module);
compiled.filename = filename;
compiled.paths = Module._nodeModulePaths(__dirname);
compiled._compile(result.outputFiles[0].text, filename);
