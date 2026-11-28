---
name: Expo web inactive-tab accessibility
description: Why inactive web scenes need focus-aware hiding without discarding tab state.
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
