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

Keep calendar-only response dates as calendar strings rather than silently
introducing a time of day.

**Why:** The installed generator coerced a date-formatted response into a Date;
JSON serialization then emitted an artificial midnight timestamp instead of
the intended calendar day. Client types alone did not catch the wire mismatch.

**How to apply:** Assert the exact serialized day and validator round-trip.
For day-only transport fields, use a validated string pattern or explicit
day-preserving normalization. Keep genuine event instants and timezones intact;
do not globally disable validation or patch generated output.
