import lookupTimezone from "tz-lookup";
import settlements from "./social/places.json";
import { coarsePlace } from "./social/places";

export const EVENT_RADIUS_KM = 160;
export function eventArea(lat: number, lng: number, label?: string) {
  return { lat, lng, label: label ?? coarsePlace({ lat, lng }), timezone: lookupTimezone(lat, lng) };
}
const normalized = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Existing public-domain Natural Earth city data. No rider GPS or event address
 * is sent to an external geocoder; these are explicitly approximate areas. */
export function searchEventAreas(query: string) {
  const terms = normalized(query).split(/\s+/).filter(Boolean);
  return settlements.filter(row => terms.every(term => normalized(`${row[0]} ${row[1]}`).includes(term)))
    .sort((a, b) => Number(normalized(String(b[0])).startsWith(terms[0])) - Number(normalized(String(a[0])).startsWith(terms[0])))
    .slice(0, 10).map(row => eventArea(Number(row[2]), Number(row[3]), `${row[0]}, ${row[1]}`));
}

/** Partial updates may retain the other coordinate, but never leave half a point. */
export function validateEventArea(data: Record<string, unknown>, old: Record<string, unknown> = {}, required = false) {
  const lat = data.location_lat === undefined ? old.location_lat : data.location_lat;
  const lng = data.location_lng === undefined ? old.location_lng : data.location_lng;
  if ((lat == null) !== (lng == null))
    throw Object.assign(new Error("Set both event area coordinates, or clear both."), { status: 400 });
  if (required && lat == null)
    throw Object.assign(new Error("Confirm a meeting point on the map before saving."), { status: 400 });
}
