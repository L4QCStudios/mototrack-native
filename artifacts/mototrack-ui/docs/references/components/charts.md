# Charts · chunk 2 · implemented (web)
Source: retained brief §4 charts. Export `src/components/ui/telemetry-chart.tsx:
TelemetryChart`; story `src/preview/demos/telemetry-chart.tsx` (labelled
demonstration data). Plain SVG paths (native-portable geometry). Props: data
{x,y}[], title, xUnit, yUnit, variant line|area, gridLines, formatX/Y, zeroBased,
emptyLabel. Teal line/area, muted grid at `--component-grid-opacity`, JetBrains Mono
axes with units. role=img with min/max summary. Renders supplied values only;
the app keeps calculations and units. Native: `src/components/native/telemetry-chart.tsx`.
