# Inputs · chunk 1 · pilot implemented
Source: retained brief §4 inputs, §2 targets/focus.
Export `components/ui/input: Input`; story `demos/input`.
Retained real forward-ref input primitive; standard controlled/uncontrolled props.
Labeled, editable, focused, invalid+message, read-only, disabled states.
Garage/border1, radius12, min48, teal focus, danger errors. Depends on tokens/Inter.
Label and error text compose beside the input; aria-describedby links the error.
Native: `src/components/native/input.tsx` (see AGENTS.md for API differences).
