---
name: Road data provider policy
description: Why a public OSM endpoint cannot be chosen on license and HTTP status alone.
---
Check a road provider's current service-use policy separately from the OSM data
license, and confirm a successful test contains relevant road geometry.

**Why:** During discovery implementation the main public Overpass service explicitly
discouraged regular application backends and restricted fast-deployed AI apps.
Other listed instances permitted project use. A successful residential-only query
in a civic district returned no ways; HTTP 200 alone did not establish road coverage.

**How to apply:** When changing sources, read the provider's official current terms,
verify its regional extract actually covers the requested area, test a non-empty
bounded road query, and retain explicit pending/retry states rather than substituting
decorative or demo geometry. Free public access is not an uptime guarantee.
