---
name: Worldwide language support
description: MotoTrack's approved language coverage and the distinction between language and riding region.
---
MotoTrack is intended for a worldwide audience. The user approved a first release targeting 35 languages, including right-to-left and non-Latin scripts.

**Why:** The user said, “Make it compatible with as many languages possible. I want the app to reach worldwide levels,” and selected the recommended 35-language scope.

**How to apply:** Keep app-generated copy localizable, while preserving riders' own names and content. Phone-language detection is the default; a manual language preference follows the account. Language must not change event discovery boundaries, actual event instants, timezone rules, seasonal notification policy or ride qualification rules. Measurement preferences change presentation and input conversion, not the canonical stored ride measurements. Initial translations require native-speaker review, particularly safety, permissions and purchase wording.

Locale changes must not restart the app or remount recording state. Compile-time localization must be applied before React Compiler's memoization, with explicit locale dependencies for translated display values.

**Why:** Memoized JSX can retain an earlier language, while a forced reload could interrupt an active ride. Display conversion must also happen before rounding to preserve tracking precision.

**How to apply:** Keep canonical values and user-written content outside translation lookups; keep physical map/chart geometry independent of RTL layout. Verify reactive language changes without resetting drafts or recording providers.

Historical activity messages retain their saved text rather than being reverse-parsed for translation. Count-aware wording is explicitly opt-in for app-owned templates with raw numeric counts; never infer a count from rider text.

**Why:** Rendered sentences mix system wording with rider handles and names; guessing parameter boundaries can alter user content.

**How to apply:** Localize new notifications from explicit templates and parameters. If historical messages later need re-localization, store structured template keys and parameters instead of matching rendered sentences.

Compiler-generated identifier references must be cloned, and injected imports must have their bindings registered before Metro rewrites them.

**Why:** Metro's import rewriting can turn an unregistered/shared reference into a namespace-object call. Type checks and a plain Babel/TypeScript transform do not expose this runtime failure.

**How to apply:** Treat the generated AST as a tree, refresh scope bindings after injecting imports, and keep an execution test using Metro's actual import transform.

Already-localized notification banks must not be extracted again as English UI
messages. English-only legal review drafts remain outside normal UI translation.

**Why:** Re-extracting a multilingual template bank treats foreign-language text
as English keys, duplicates translation work and can alter named placeholders.
Machine translation also does not approve a legal document.

**How to apply:** Keep direct language-indexed templates separate from catalog
extraction, preserve interpolation tokens, and obtain separate review for legal
translations and safety-critical wording.
