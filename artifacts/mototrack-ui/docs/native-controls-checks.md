# Shared native control regression checks

From the repository root:

```sh
pnpm --filter @workspace/mototrack-ui run test:native
```

After the normal `pnpm install --frozen-lockfile`, this command needs no running
workflow, browser, Expo session, credentials, rider account or database.
Node's test runner exits nonzero if compilation or any assertion fails.

## Coverage

The suite compiles and mounts the actual library TSX with React DOM and React
Native Web in JSDOM. React state/hooks, TextInput, Pressable, localization,
typography, theme and generated tokens are real; only icons/fonts and device
haptics are replaced. No consumer application code is imported.

- Field/Input: single-line and multiline edits update isolated parent state;
  parent changes update the controlled value; refs reach the input, support
  focus/blur and clear on unmount; caller focus/blur callbacks still run.
- Field focus: teal border, 2px focus width, blur reset, error border/message
  precedence and read-only propagation.
- Button: all supported sizes retain at least 48px CSS height/width; enabled
  clicks activate, disabled/loading/both refuse click and Enter/Space attempts;
  loading displays a spinner.
- IconButton and Chip: enabled presses and disabled refusal; selected icon
  border and controlled chip selection, including small chips and ChipSelect.
- Card, Panel and CutBox: interactive targets, click forwarding, focus and blur;
  static cards and informational chips do not become buttons.
- Theme and every enabled interactive family: teal `#2BD9C4` focus outline,
  2px width/offset, solid style and blur cleanup. Theme touch/button metrics and
  rendered CSS target minimums must remain at least 48px.

The fixtures and helpers live in `scripts/tests/`; the command entry is
`scripts/native-controls.test.cjs`. Compilation stays in memory and leaves no
generated test bundle behind.

## Boundaries

JSDOM has no layout engine: target assertions inspect the final computed CSS
minimums, not measured device geometry. Focus uses DOM focus/blur; this suite
does not certify physical keyboard navigation or native gesture delivery.
JSDOM does not synthesize a browser's default click from Enter/Space on native
HTML buttons, so enabled activation uses click events, not claimed keyboard
activation coverage. ResizeObserver is a no-op because scrolling/layout is not
under test.

Selection is checked through the actual selected border and local state.
React Native Web 0.21.4 does not project the composite `accessibilityState`
selected/busy fields into DOM ARIA attributes; this suite does not claim
screen-reader announcement coverage.

These are library-level checks, not a replacement for physical-device
account/GPS release checks. They neither run nor change authentication,
recording, rider accounts, saved rides or application flows.
