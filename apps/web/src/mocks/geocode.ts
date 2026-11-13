/**
 * The mock's fake geocoder. Real geocoding is a backend concern; the demo just
 * needs a stable pin near the shop for any address. Deterministic: the same
 * address always yields the same point, hashed with FNV-1a and spread over
 * ±0.02° latitude / ±0.03° longitude around the shop (a few kilometres).
 */
import { SHOP_GEO, type GeoPoint } from "@barberbot/shared";

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** Same input -> same output, always inside the bounds. */
export function geocode(address: string): GeoPoint {
  const hash = fnv1a(address.trim().toLowerCase());
  const latOffset = ((hash % 2001) / 1000 - 1) * 0.02; // -0.02 .. +0.02
  const lngOffset = ((Math.floor(hash / 2001) % 3001) / 1000 - 1) * 0.03; // -0.03 .. +0.03
  return { lat: SHOP_GEO.lat + latOffset, lng: SHOP_GEO.lng + lngOffset };
}
