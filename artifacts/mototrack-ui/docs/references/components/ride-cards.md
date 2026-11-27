# Ride cards · chunk 2 · implemented
Source: retained brief §4 ride card. Export `src/components/ui/ride-card.tsx: RideCard`;
story `src/preview/demos/ride-card.tsx`. Composes Card + RouteLine.
Props: title, date, route (RoutePoint[]), stats (exactly three; first teal), onOpen,
children. With onOpen the whole card is one button (48px+ target, labelled).
Title Space Grotesk 20, caption date, teal route with chalk end dot, mono 26 stats
(`--component-ride-stat-size`), muted uppercase units below. Native adapter pending;
preserve visibility/media/navigation in native integration.
Native: `src/components/native/ride-card.tsx` (see AGENTS.md for API differences).
