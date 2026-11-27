# Cards · chunk 1 · pilot implemented
Source: retained brief §4 cards. Export `components/ui/card: Card`,
CardHeader, CardTitle, CardDescription, CardContent, CardFooter.
Story `demos/card`; retained forward-ref composition primitive, restyled.
Garage surface, border1, radius20, padding24 in the current composition;
source allows16–24. No shadow. Depends on tokens and typography.
Ride-specific cards are implemented separately in the RideCard family.
Native: `src/components/native/card.tsx` (see AGENTS.md for API differences).
