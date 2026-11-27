# Loading · chunk 3 · implemented (web)
Source: retained brief §4 loading. Export `src/components/ui/loading.tsx: Skeleton,
Spinner, LoadingRegion`; story `src/preview/demos/loading.tsx`. Skeleton: garage
fill, border 1, line|card shapes, aria-hidden. Spinner: orange stroke
(`--component-spinner-size`), role=status with visible or sr-only label.
LoadingRegion sets aria-busy and announces its label. Opacity/rotation animation
stops under prefers-reduced-motion. Never hide an error behind loading.
Native: `src/components/native/loading.tsx` (see AGENTS.md for API differences).
