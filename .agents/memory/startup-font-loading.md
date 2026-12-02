---
name: Startup font loading
description: Icon-font failures can escape the branded-font startup gate on cold Expo web loads.
---
The startup font gate must include the icon font, not just brand typography.

**Why:** Lazy icon loading timed out on a cold Preview after the brand fonts had
loaded, allowing an asynchronous font error to interrupt otherwise successful
startup. A slow first Metro compilation alone is not proof of a navigation hang.

**How to apply:** Catch font-load rejection, provide a text-only retry state that
does not itself require icons, and distinguish cold bundling from a settled
runtime failure before changing provider or navigation structure.
