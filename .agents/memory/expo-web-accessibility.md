---
name: Expo web accessibility boundaries
description: Native/Web forwarding differences for inactive tabs and selected or busy controls.
---
Keep inactive web tab scenes mounted but hidden from keyboard and screen-reader
navigation.

**Why:** Expo Router SDK 58 passes HTML `inert` through React Native View, but
React Native Web 0.21.4 filters that prop. Visually covered inactive screens can
therefore expose duplicate controls and headings to accessibility tools.

**How to apply:** Preserve focus-aware web scene hiding rather than unmounting
tabs and losing form state. Leave native navigation unchanged. When upgrading
Router or React Native Web, check actual DOM forwarding and tab focus restoration
before removing the compatibility behavior.

React Native Web 0.21.4 also does not project composite `accessibilityState`
selected/busy fields into DOM ARIA attributes.

**Why:** Rendering real shared controls showed visual selection/loading changes
without corresponding DOM accessibility state. Native composite props alone
did not establish web forwarding.

**How to apply:** Preserve native composite state, but verify actual DOM output.
Button-role selections use web `aria-pressed`, not the `aria-selected` state
intended for tabs/options; ordinary action buttons without selection should not
become toggles. Use the supported flat `aria-busy` alias for loading. Test both
directions and disabled/loading independence. DOM assertions are not proof of
what a physical screen reader speaks.
