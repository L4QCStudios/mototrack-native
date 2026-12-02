import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { translateFromCatalog } from "@workspace/i18n";
import { catalogs } from "@workspace/i18n/catalogs";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const babel = require("@babel/core");
const directory = path.dirname(fileURLToPath(import.meta.url));
const filename = path.resolve(directory, "../../components/pro-purchases.tsx");
const metro = require(require.resolve("metro-transform-plugins", {
  paths: [require.resolve("expo/metro-config")],
}));
const source = babel.transformSync(fs.readFileSync(filename, "utf8"), {
  filename, babelrc: false, configFile: false,
  parserOpts: { plugins: ["typescript", "jsx"] },
  plugins: [require("../../scripts/i18n-plugin.cjs"), [
    metro.importExportPlugin, { importDefault: "_importDefault", importAll: "_importAll" },
  ]],
}).code;
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

function nodes(node: any): any[] {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children)];
}

function fixture(language: keyof typeof catalogs, priceString: string | null) {
  const state: any[] = [];
  let cursor = 0;
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const ui = new Proxy({}, { get: (_target, key) => key });
  const billing = {
    annual: priceString === null ? null : {
      product: {
        priceString,
        // Deliberately inconsistent raw metadata catches formatting the numeric
        // amount or replacing the store's currency using the UI language.
        price: 34.99, currencyCode: "USD", subscriptionPeriod: "P1Y",
      },
    },
    testMode: true, loading: false, busy: false,
    pendingVerification: false, error: null, notice: null,
    purchase: () => { throw new Error("Rendering must not purchase."); },
    restore() {}, verify() {}, retry() {},
  };
  const translate = (message: string, parameters = {}) =>
    translateFromCatalog(catalogs[language] ?? catalogs.en!, message, parameters);
  const ports: Record<string, any> = {
    react: {
      useEffect() {},
      useState(initial: unknown) {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (value: unknown) => { state[index] = value; }];
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-native": ui,
    "@clerk/expo": { useAuth: () => ({ userId: "fixture-owner" }) },
    "@/components/LegalLinks": { LegalLinks: "LegalLinks" },
    "@/lib/revenuecat": { useSubscription: () => billing },
    "@/lib/usage": { useUsage: () => ({ recPhase: "idle" }) },
    "@/lib/localization/runtime": {
      tr: translate, useLocaleSnapshot: () => ({ language, locale: language, units: "metric" }),
      convertDisplayMeasurement: (value: unknown) => value,
      displayMeasurementUnit: (value: unknown) => value,
    },
    "@workspace/mototrack-ui/components/native/theme": { C: {}, space: {} },
  };
  for (const name of ["button", "card", "alert", "typography"]) {
    ports["@workspace/mototrack-ui/components/native/" + name] = ui;
  }
  const exports: Record<string, any> = {};
  function dependency(name: string) {
    if (!(name in ports)) throw new Error("Unexpected dependency: " + name);
    return ports[name];
  }
  vm.runInNewContext(compiled, {
    exports, require: dependency, _importAll: dependency,
    _importDefault: (name: string) => dependency(name).default ?? dependency(name),
  });
  return {
    billing,
    render() { cursor = 0; return nodes(exports.ProPurchaseActions({})); },
    translate,
  };
}

// Opaque sample SDK strings, not live prices or currency-conversion promises.
const storePrices = [
  ["Canada", "CA$49.99"],
  ["French Canada", "49,99\u00a0$\u00a0CA"],
  ["Italy", "39,99\u00a0€"],
  ["South Africa", "R\u00a0699,99"],
  ["Nigeria", "₦24,900.00"],
  ["Kenya", "Ksh\u00a04,500.00"],
  ["Japan", "￥5,000"],
  ["Egypt", "\u200f٩٩٩٫٩٩\u00a0ج.م.\u200f"],
] as const;

for (const [store, priceString] of storePrices) {
  test(`the compiled Pro UI preserves ${store} store pricing across all app languages`, () => {
    for (const language of Object.keys(catalogs) as (keyof typeof catalogs)[]) {
      const f = fixture(language, priceString);
      let tree = f.render();
      const button = tree.find(node => node.props?.testID === "go-pro");
      assert.equal(button.props.label, f.translate("Go Pro — {price}/year", { price: priceString }));
      assert(button.props.label.includes(priceString), String(language));
      button.props.onPress();
      tree = f.render();
      const modal = tree.find(node => node.type === "Modal");
      assert.equal(modal.props.visible, true);
      assert(nodes(modal).some(node => typeof node.props?.children === "string" &&
        node.props.children.includes(priceString)), String(language));
    }
  });
}

test("disabled billing and missing product data never substitute a USD price", () => {
  for (const language of Object.keys(catalogs) as (keyof typeof catalogs)[]) {
    const f = fixture(language, null);
    f.billing.testMode = false;
    const tree = f.render();
    const button = tree.find(node => node.props?.testID === "go-pro");
    assert.equal(button.props.disabled, true);
    assert.equal(button.props.label, f.translate("Go Pro"));
    assert(!tree.some(node => typeof node.props?.children === "string" &&
      /34\.99|5\.99|\bUSD\b/.test(node.props.children)));
    assert.equal(tree.find(node => node.type === "Modal").props.visible, false);
  }
});
