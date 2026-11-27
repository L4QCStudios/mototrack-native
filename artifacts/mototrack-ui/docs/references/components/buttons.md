# Buttons · chunk 1 · pilot implemented
Source: retained brief §4 buttons, §2 targets/focus.
Export `components/ui/button: Button`; story `demos/button`.
Implementation: retained Radix Slot + cva scaffold primitive, restyled to tokens.
Variants: primary/default, secondary/outline, neutral/secondary, destructive,
ghost and link. All sizes retain 48px minimum. Dependencies Inter and tokens.
States: default, disabled, loading, keyboard focus, active, link composition.
Native migration must preserve existing press callbacks and haptics.
Native: `src/components/native/button.tsx` (see AGENTS.md for API differences).
