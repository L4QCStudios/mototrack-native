---
name: Generated response validation
description: Preserving intended model fields in Orval-generated Zod responses.
---
Declare model fields explicitly when a nested response is validated with a
generated Zod object. Do not assume an OpenAPI object's `additionalProperties:
true` makes the generated validator preserve undeclared fields.

**Why:** The installed generator produced a stripping Zod object for a component
with explicit properties plus `additionalProperties: true`. A nested generic
record lost identity and detail fields during response validation, despite the
client type accepting them.

**How to apply:** Inspect the generated validator and test the serialized API
response, not only the TypeScript types. Prefer a purpose-specific response
schema and regeneration over patching generated files or globally weakening
validation.
