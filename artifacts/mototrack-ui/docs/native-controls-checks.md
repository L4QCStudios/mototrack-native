# Shared native control regression checks

From the repository root:

```sh
pnpm --filter @workspace/mototrack-ui run test:native
```

After the normal `pnpm install --frozen-lockfile`, this command needs no running
workflow, browser, Expo session, credentials, rider account or database.
Node's test runner exits nonzero if compilation or any assertion fails.

## Automated validation

From the repository root, `pnpm run check:controls` installs dependencies with
`pnpm install --frozen-lockfile`, then runs the same isolated control suite.
It intentionally requires Node 24+, matching the workspace's Node 24 toolchain
and the CI job. Pinned JSDOM 29.0.1 supports that Node line.

The repository job in `.github/workflows/shared-controls.yml` runs it on pushes, pull
requests and manual dispatch, using Node 24 and the root pinned pnpm version.
It has no services, application credentials, account fixtures or browser setup.
Failed installs, assertions and terminated child processes return a nonzero
exit; tests are never added to app startup, builds or post-merge database setup.

There is no GitHub remote configured in this workspace, so local/project
validation can be verified here, but a hosted Actions run requires pushing to a
GitHub repository. Requiring that status before GitHub merges is an owner-set
branch protection rule; this change does not alter repository permissions.

The project validation registration was not retained: it generated a default
Run workflow containing the test command. Runtime workflow configuration was
restored instead of coupling tests to app launch.

Failure propagation can be checked with a disposable Node preload that registers
a failing `node:test` assertion in `native-controls.test.cjs` processes. Run
the unchanged root gate with that process-local preload, confirm a nonzero
result, then remove the preload and confirm a normal pass. Do not leave a
permanent failure flag or mutate rider accounts to test the gate.

`check:release` remains a separate release-readiness audit. These controls checks
do not approve store billing, clear policy approval gates, or replace physical
device, background GPS, sign-in, notification or account release evidence.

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
  loading displays a spinner and sets real DOM `aria-busy`; busy changes
  false/true/false independently of explicit disabled state. Finishing loading
  restores activation only when the caller has not also disabled the button.
- IconButton and Chip: enabled presses and disabled refusal; selected icon
  border and controlled chip selection, including small chips and ChipSelect.
  Real DOM `aria-pressed` follows selection both ways, including parent-driven
  icon resets and exactly one selected ChipSelect option. Ordinary action icons
  and informational chips are not exposed as toggle buttons.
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

## Native/web accessibility boundary

React Native Web 0.21.4 does not project composite `accessibilityState.selected`
or `.busy` into DOM ARIA attributes. The components retain these composite
states for iOS/Android, and Button also supplies the supported flat `aria-busy`
alias with the same value.

Interactive chips and active-capable icon buttons retain their button role.
On web their selection is exposed through `aria-pressed`, the valid toggle-button
state, rather than `aria-selected` (which belongs to roles such as tabs/options).
That web-only prop is not sent to native hosts. An omitted `active` value leaves
ordinary action buttons untoggled; controlled false/true values are explicit.
No roles, hit targets, visual tokens, disabled behavior or activation callbacks
were changed.

The suite checks actual rendered DOM attributes and transitions, not a source
regex or a mocked Pressable. It does not certify what VoiceOver, TalkBack or any
browser/screen-reader combination speaks; those require device/assistive-tech
verification. JSDOM and native accessibility-host behavior are different checks.

These are library-level checks, not a replacement for physical-device
account/GPS release checks. They neither run nor change authentication,
recording, rider accounts, saved rides or application flows.
