# Maps · chunk 2 · implemented (web geometry)
Source: retained brief §4 maps. Export `src/components/ui/route-preview.tsx:
RoutePreview, RouteLine`; geometry `src/lib/route-geometry.tsx`; story
`src/preview/demos/route-preview.tsx`. Product-agnostic SVG route surface: no
tiles, no remote service, no Roads/Discovery. Asphalt surface, border 1, radius 20.
Recorded/live teal 4 round (`--component-route-width`), planned orange dashed,
start success, finish chalk, current chalk with teal pulse (reduced-motion static).
Points auto-fit; invertY (default) treats y as latitude. Empty state included.
Native map adapter pending; preserve current GPS/camera data.
Native: `src/components/native/route-preview.tsx` (see AGENTS.md for API differences).
