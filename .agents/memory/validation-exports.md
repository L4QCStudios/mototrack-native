---
name: Generated validation exports
description: Why validation code generation must preserve an explicit public barrel.
---
Avoid automatically exporting both generated operation validation values and generated TypeScript operation models from one barrel when their names overlap.

**Why:** The generator can append a wildcard model export to a manually corrected barrel on the next run, reintroducing ambiguous names. Correcting only the barrel is not durable.

**How to apply:** Preserve explicit public exports and disable the generator's automatic index creation for validation output. Regenerate after contract changes rather than editing generated files.
