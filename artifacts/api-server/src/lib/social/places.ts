import settlements from "./places.json";
import { meters, type LinePoint } from "./geometry";
/** Public-domain Natural Earth 1:50m settlement names, not Google/Apple data.
 * Rounded input and city-level output only; no GPS is sent to any geocoder. */
export function coarsePlace(point: LinePoint) {
  const cell = { lat: Math.round(point.lat * 20) / 20, lng: Math.round(point.lng * 20) / 20 };
  let nearest = settlements[0]!, best = Infinity;
  for (const row of settlements) {
    const d = meters(cell, { lat: Number(row[2]), lng: Number(row[3]) });
    if (d < best) { best = d; nearest = row; }
  }
  return best < 75000 ? `Near ${nearest[0]}, ${nearest[1]} (approximate area)`
    : `${Math.max(50, Math.round(best / 50000) * 50)} km from ${nearest[0]}, ${nearest[1]} (approximate area)`;
}
