// Main-agent pilot check. Uses the already-installed Chromium over CDP;
// no account sign-in, app data, push delivery or recording is touched.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const root = new URL("../", import.meta.url);
const source = JSON.parse(readFileSync(new URL("tokens.json", root), "utf8"));
assert.deepEqual(Object.keys(source.color.light).sort(), Object.keys(source.color.dark).sort());
const palette = new Set(["#14161A", "#1E2228", "#343A44", "#F4F2EE", "#A3AAB5", "#FF5A1F", "#D63F0A", "#2BD9C4", "#FFB020", "#FF5C5C", "#6FE08A"]);
assert.deepEqual(new Set(Object.values(source.brand).filter(v => v?.$value).map(v => v.$value)), palette);
const svg = readFileSync(new URL("assets/logo-mark.svg", root), "utf8");
assert(svg.includes('points="10,52 10,12 30,36 50,12 50,40"'));
assert(svg.includes('cx="50" cy="53" r="6"'));
assert(!/<script|foreignObject|\bon\w+=|\bhref=/i.test(svg));
const res = await fetch("http://127.0.0.1:9223/json/new?http://localhost:80/mototrack-ui/", { method: "PUT" });
const target = await res.json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let id = 0;
const pending = new Map();
const errors = [];
socket.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.text);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  }
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => { const key = ++id; pending.set(key, { resolve, reject }); socket.send(JSON.stringify({ id: key, method, params })); });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function until(expression) {
  const stop = Date.now() + 12000;
  while (Date.now() < stop) { if (await evaluate(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); }
  throw new Error(`Timed out: ${expression}`);
}
async function page(name) {
  await evaluate(`location.hash=${JSON.stringify(`page=${name}`)}`);
  await until(`document.querySelector('main h1')?.textContent===${JSON.stringify(name === "components-buttons" ? "Buttons" : name === "components-chips" ? "Chips" : name === "components-inputs" ? "Inputs" : name === "components-cards" ? "Cards" : name === "brand-logo" ? "Logo" : "MotoTrack Design System")}`);
  await until(`!document.querySelector('main')?.textContent.includes('Loading component preview')`);
}
try {
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.bringToFront");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await until(`!!document.querySelector('.mt-stage .mt-logo')`);
  await evaluate("document.fonts.ready");
  await evaluate(`document.fonts.load('500 28px "JetBrains Mono"')`);
  const main = await evaluate(`(() => { const b=document.querySelector('main .mt-button-primary'); const c=getComputedStyle(b); return { padding:c.paddingLeft, height:b.getBoundingClientRect().height, bg:c.backgroundColor, color:c.color, body:getComputedStyle(document.body).backgroundColor, fonts:[document.fonts.check('700 32px "Space Grotesk"'),document.fonts.check('400 16px Inter'),document.fonts.check('500 28px "JetBrains Mono"')], overflow:document.documentElement.scrollWidth>innerWidth }; })()`);
  assert.equal(main.padding, "28px");
  assert(main.height >= 48);
  assert.equal(main.bg, "rgb(255, 90, 31)");
  assert.equal(main.color, "rgb(20, 22, 26)");
  assert.equal(main.body, "rgb(20, 22, 26)");
  assert(main.fonts.every(Boolean));
  assert(!main.overflow);
  await page("components-buttons");
  await until(`!!document.querySelector('main button.mt-button-primary')`);
  // Native keyboard activation, not just a direct handler call.
  await evaluate(`document.querySelector('main button.mt-button-primary').focus()`);
  assert(await evaluate(`document.activeElement.matches('main button.mt-button-primary')`));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await until(`document.querySelector('main [role=status]')?.textContent.includes('activations: 1')`);
  assert(await evaluate(`document.querySelector('main button[disabled]')?.disabled`));
  assert(await evaluate(`document.querySelector('main button[aria-busy=true]')?.disabled`));
  const focus = await evaluate(`getComputedStyle(document.activeElement).outlineColor`);
  assert.equal(focus, "rgb(43, 217, 196)");
  await evaluate(`document.querySelector('main a[href="#page=components-inputs"]').click()`);
  await until(`!!document.querySelector('main input[aria-invalid=true]')`);
  // React controlled input: use its native setter and bubbling input event.
  await evaluate(`(() => { const i=document.querySelector('main input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Canyon loop'); i.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  assert.equal(await evaluate(`document.querySelector('main input').value`), "Canyon loop");
  assert(await evaluate(`!!document.getElementById(document.querySelector('main input[aria-invalid=true]').getAttribute('aria-describedby'))`));
  await page("components-chips");
  await until(`!!document.querySelector('main button.mt-chip')`);
  await evaluate(`Array.from(document.querySelectorAll('main button')).find(b=>b.textContent==='Everyone').click()`);
  await until(`document.querySelector('main button[aria-pressed=true]')?.textContent==='Everyone'`);
  for (const name of ["components-cards", "brand-logo"]) await page(name);
  await evaluate(`document.querySelector('[aria-label="Toggle derived light reference"]').click()`);
  await until(`!document.documentElement.classList.contains('dark')`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('main .mt-logo-mark')).color`), "rgb(20, 22, 26)");
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('main .mt-logo-dot')).color`), "rgb(214, 63, 10)");
  await evaluate(`document.querySelector('[aria-label="Toggle derived light reference"]').click()`);
  await page("overview");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert(!await evaluate("document.documentElement.scrollWidth > innerWidth"));
  await evaluate(`document.querySelector('.mt-mobile-nav').open=true`);
  await evaluate(`Array.from(document.querySelectorAll('.mt-mobile-nav button')).find(b=>b.textContent==='Inputs').click()`);
  await until(`document.querySelector('main h1')?.textContent==='Inputs'`);
  assert(!await evaluate(`document.querySelector('.mt-mobile-nav').open`));
  assert(!await evaluate("document.documentElement.scrollWidth > innerWidth"));
  assert.deepEqual(errors, []);
  console.log("PASS: exact palette/logo, parity of light/dark roles, desktop/mobile layout, loaded fonts, target/padding/colors, keyboard focus and activation, disabled/loading, composed links, controlled input/error, chip selection, light-logo variant and mobile navigation.");
} finally {
  socket.close();
  await fetch(`http://127.0.0.1:9223/json/close/${target.id}`);
}
