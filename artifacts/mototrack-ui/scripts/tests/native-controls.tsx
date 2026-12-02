import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import React, { act, createRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Text } from "react-native";
import { Field, Input } from "../../src/components/native/input";
import { Button, IconButton } from "../../src/components/native/button";
import { Chip, ChipSelect } from "../../src/components/native/chip";
import { Card, Panel, CutBox } from "../../src/components/native/card";
import { C, M, useFocusRing } from "../../src/components/native/theme";

let root: Root | undefined;
let container: HTMLDivElement;
function mount(children: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(children));
}
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container?.remove();
});
after(() => window.close());
function byID(id: string): HTMLElement {
  const element = container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  assert.ok(element, `Missing control: ${id}`);
  return element;
}
function style(element: Element) { return getComputedStyle(element); }
function click(element: HTMLElement) {
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}
function keyboard(element: HTMLElement, key = "Enter") {
  act(() => element.focus());
  for (const type of ["keydown", "keyup"]) {
    act(() => element.dispatchEvent(new KeyboardEvent(type, { key, code: key === " " ? "Space" : key, bubbles: true, cancelable: true })));
  }
}
function edit(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  // Use the DOM setter rather than React's value tracker; React must consume
  // the input event and rerender the controlled value from sample state.
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function target(element: HTMLElement, width = true) {
  const css = style(element);
  assert.ok(Math.max(parseFloat(css.height) || 0, parseFloat(css.minHeight) || 0) >= 48, `${element.textContent}: height must be >=48`);
  if (width) assert.ok(Math.max(parseFloat(css.width) || 0, parseFloat(css.minWidth) || 0) >= 48, `${element.textContent}: width must be >=48`);
}
const teal = "rgb(43, 217, 196)";
function ring(element: HTMLElement) {
  assert.notEqual(style(element).outlineColor, teal, "No resting focus ring");
  act(() => element.focus());
  assert.equal(document.activeElement, element);
  assert.equal(style(element).outlineColor, teal);
  assert.equal(style(element).outlineWidth, "2px");
  assert.equal(style(element).outlineStyle, "solid");
  assert.equal(style(element).outlineOffset, "2px");
  act(() => element.blur());
  assert.notEqual(style(element).outlineColor, teal, "Blur must clear the ring");
}

for (const multiline of [false, true]) {
  test(`Field controlled ${multiline ? "multiline" : "text"} updates, caller events and imperative ref`, () => {
    const ref = createRef<any>();
    const events: string[] = [];
    function Sample() {
      const [value, setValue] = useState("Local sample");
      return <>
        <Field ref={ref} label="Ride title" hint="Only local state" multiline={multiline} value={value}
          onChangeText={text => { events.push(text); setValue(text); }}
          onFocus={() => events.push("focus")} onBlur={() => events.push("blur")} />
        <output>{value}</output>
        <button onClick={() => setValue("Reset sample")}>Reset</button>
      </>;
    }
    mount(<Sample />);
    const input = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(multiline ? "textarea" : "input")!;
    assert.ok(input);
    assert.equal(Input, Field, "Input must retain the same forwarded-ref API");
    assert.equal(input.getAttribute("aria-label"), "Ride title");
    assert.equal(ref.current, input, "Ref must reach TextInput, not its wrapper");
    target(input, false);
    act(() => ref.current.focus());
    assert.equal(document.activeElement, input);
    assert.equal(style(input).borderColor, teal);
    assert.equal(style(input).borderWidth, "2px");
    edit(input, "Canyon loop");
    assert.equal(container.querySelector("output")!.textContent, "Canyon loop");
    assert.equal(input.value, "Canyon loop");
    click(container.querySelector("button")!);
    assert.equal(input.value, "Reset sample", "Parent updates must reach the input");
    act(() => ref.current.blur());
    assert.notEqual(style(input).borderColor, teal);
    assert.deepEqual(events, ["focus", "Canyon loop", "blur"]);
    act(() => root!.unmount());
    root = undefined;
    assert.equal(ref.current, null, "Unmount must detach forwarded ref");
  });
}

test("Field error takes precedence over focus, exposes its message, and read-only stays read-only", () => {
  mount(<Field label="Title" error="Enter a title" editable={false} value="Saved title" />);
  const input = container.querySelector("input")!;
  assert.equal(input.readOnly, true);
  act(() => input.focus());
  // Browser serialization may normalize hex colors; compare with a DOM probe.
  const probe = document.createElement("div");
  probe.style.color = C.danger;
  document.body.append(probe);
  assert.equal(style(input).borderColor, style(probe).color);
  probe.remove();
  assert.match(container.querySelector('[aria-live="polite"]')!.textContent!, /Enter a title/);
});

for (const size of ["sm", "md", "lg", "default", "icon"] as const) {
  test(`Button ${size} supports presses, >=48 targets and teal keyboard focus`, () => {
    let presses = 0;
    mount(<Button testID="button" label="Local button" size={size} onPress={() => presses++} />);
    const button = byID("button");
    target(button);
    ring(button);
    click(button);
    assert.equal(presses, 1);
    click(button);
    assert.equal(presses, 2);
  });
}
for (const state of [{ disabled: true }, { loading: true }, { disabled: true, loading: true }]) {
  test(`Button refuses click and keyboard presses while ${JSON.stringify(state)}`, () => {
    let presses = 0;
    mount(<Button testID="off" label="Unavailable" {...state} onPress={() => presses++} />);
    const button = byID("off");
    assert.equal(button.getAttribute("aria-disabled"), "true");
    assert.equal(button.getAttribute("aria-busy"), String(!!state.loading));
    target(button);
    click(button);
    keyboard(button);
    keyboard(button, " ");
    assert.equal(presses, 0);
    if (state.loading) assert.ok(button.querySelector('[role="progressbar"]'));
  });
}
test("Button announces busy transitions separately from disabled state and restores activation", () => {
  let presses = 0;
  function Sample() {
    const [loading, setLoading] = useState(false), [disabled, setDisabled] = useState(false);
    return <>
      <Button testID="save" label="Save local sample" loading={loading} disabled={disabled} onPress={() => presses++} />
      <button data-testid="load" onClick={() => setLoading(v => !v)}>Toggle loading</button>
      <button data-testid="disable" onClick={() => setDisabled(v => !v)}>Toggle disabled</button>
    </>;
  }
  mount(<Sample />);
  const button = byID("save");
  assert.equal(button.getAttribute("aria-busy"), "false");
  click(button); assert.equal(presses, 1);
  click(byID("load"));
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.ok(button.querySelector('[role="progressbar"]'));
  click(button); keyboard(button); keyboard(button, " ");
  assert.equal(presses, 1);
  click(byID("load"));
  assert.equal(button.getAttribute("aria-busy"), "false");
  assert.notEqual(button.getAttribute("aria-disabled"), "true");
  assert.equal(button.querySelector('[role="progressbar"]'), null);
  click(button); assert.equal(presses, 2);
  click(byID("disable"));
  assert.equal(button.getAttribute("aria-busy"), "false", "Disabled is not synonymous with busy");
  click(byID("load"));
  assert.equal(button.getAttribute("aria-busy"), "true");
  click(byID("load"));
  assert.equal(button.getAttribute("aria-busy"), "false");
  assert.equal(button.getAttribute("aria-disabled"), "true", "Ending loading must not enable an explicitly disabled control");
  click(button); keyboard(button);
  assert.equal(presses, 2);
  click(byID("disable"));
  click(button); assert.equal(presses, 3);
});
test("IconButton controlled selection announces changes and parent resets", () => {
  function Sample() {
    const [active, setActive] = useState(false);
    return <>
      <IconButton testID="toggle" icon="check" label="Select local sample" active={active} onPress={() => setActive(v => !v)} />
      <button data-testid="reset" onClick={() => setActive(false)}>Reset selection</button>
    </>;
  }
  mount(<Sample />);
  const icon = byID("toggle");
  assert.equal(icon.getAttribute("aria-pressed"), "false");
  click(icon); assert.equal(icon.getAttribute("aria-pressed"), "true");
  click(icon); assert.equal(icon.getAttribute("aria-pressed"), "false");
  click(icon); assert.equal(icon.getAttribute("aria-pressed"), "true");
  click(byID("reset")); assert.equal(icon.getAttribute("aria-pressed"), "false");
});
test("IconButton exposes selection, focuses and refuses disabled presses", () => {
  let presses = 0;
  mount(<><IconButton testID="icon" icon="check" label="Select" active onPress={() => presses++} />
    <IconButton testID="off" icon="x" label="Unavailable" disabled onPress={() => presses++} /></>);
  target(byID("icon"));
  ring(byID("icon"));
  assert.equal(style(byID("icon")).borderColor, "rgb(255, 90, 31)");
  assert.equal(byID("icon").getAttribute("aria-pressed"), "true");
  assert.equal(byID("icon").getAttribute("aria-selected"), null, "Buttons use aria-pressed, not an unsupported selected attribute");
  assert.equal(byID("off").getAttribute("aria-pressed"), null, "Ordinary action icons are not toggle buttons");
  click(byID("icon"));
  click(byID("icon"));
  assert.equal(presses, 2);
  assert.equal(byID("off").getAttribute("aria-disabled"), "true");
  click(byID("off"));
  keyboard(byID("off"));
  assert.equal(presses, 2);
});
for (const small of [false, true]) {
  test(`Chip ${small ? "small" : "regular"} toggles selected state and keeps a >=48 focusable target`, () => {
    function Sample() {
      const [active, setActive] = useState(false);
      return <Chip testID="chip" label="Local chip" small={small} active={active} onPress={() => setActive(v => !v)} />;
    }
    mount(<Sample />);
    const chip = byID("chip");
    target(chip);
    ring(chip);
    const selected = () => style(chip.firstElementChild!).borderColor === "rgb(255, 90, 31)";
    assert.equal(selected(), false);
    assert.equal(chip.getAttribute("aria-pressed"), "false");
    click(chip);
    assert.equal(selected(), true);
    assert.equal(chip.getAttribute("aria-pressed"), "true");
    click(chip);
    assert.equal(selected(), false);
    assert.equal(chip.getAttribute("aria-pressed"), "false");
    assert.equal(chip.getAttribute("aria-selected"), null);
  });
}
test("ChipSelect updates controlled selection without selecting two options", () => {
  const changes: string[] = [];
  function Sample() {
    const [value, setValue] = useState<"Local" | "Touring">("Local");
    return <ChipSelect options={["Local", "Touring"]} value={value} onChange={v => { changes.push(v); setValue(v); }} />;
  }
  mount(<Sample />);
  const chips = [...container.querySelectorAll<HTMLElement>('[role="button"]')];
  assert.equal(chips.length, 2);
  const selected = () => chips.map(c => style(c.firstElementChild!).borderColor === "rgb(255, 90, 31)");
  const announced = () => chips.map(c => c.getAttribute("aria-pressed"));
  assert.deepEqual(selected(), [true, false]);
  assert.deepEqual(announced(), ["true", "false"]);
  click(chips[1]);
  assert.deepEqual(selected(), [false, true]);
  assert.deepEqual(announced(), ["false", "true"]);
  click(chips[0]);
  assert.deepEqual(selected(), [true, false]);
  assert.deepEqual(announced(), ["true", "false"]);
  assert.deepEqual(changes, ["Touring", "Local"]);
});
test("Disabled Chip refuses activation; informational Chip and Card are not buttons", () => {
  let presses = 0;
  mount(<><Chip testID="off" label="Off" disabled active onPress={() => presses++} />
    <Chip label="Informational" /><Card testID="static"><Text>Static card</Text></Card></>);
  const chip = byID("off");
  assert.equal(chip.getAttribute("aria-disabled"), "true");
  assert.equal(chip.getAttribute("aria-pressed"), "true");
  click(chip);
  keyboard(chip);
  assert.equal(presses, 0);
  assert.equal(container.querySelectorAll('[role="button"]').length, 1);
  assert.equal(byID("static").getAttribute("tabindex"), null);
});
for (const Component of [Card, Panel, CutBox]) {
  test(`${Component.name} forwards activation and renders a >=48 target with teal focus`, () => {
    let presses = 0;
    mount(<Component testID="card" onPress={() => presses++}><Text>Local card</Text></Component>);
    const card = byID("card");
    target(card);
    ring(card);
    click(card);
    click(card);
    assert.equal(presses, 2);
  });
}
test("Theme focus hook uses the brand teal and clears on blur", () => {
  function Sample() {
    const { focusProps, ring } = useFocusRing();
    return <button data-testid="focus" {...focusProps} style={ring ?? {}}>Focus sample</button>;
  }
  mount(<Sample />);
  assert.equal(C.teal.toUpperCase(), "#2BD9C4", "Focus must remain teal, not action orange");
  assert.equal(M.focus, 2);
  assert.ok(M.touch >= 48);
  assert.ok(M.buttonHeight >= 48);
  ring(byID("focus"));
});
