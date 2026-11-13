/**
 * Route geometry from the public OSRM demo router. The only file that talks to
 * OSRM; returns null on any failure so the UI can fall back to straight lines.
 */
import type { GeoPoint } from "@barberbot/shared";

const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";
const TIMEOUT_MS = 5000;

interface OsrmBody {
  routes?: { geometry?: { coordinates?: [number, number][] } }[];
}

/** The driving route through the points in order, or null when OSRM fails. */
export async function fetchRouteGeometry(points: GeoPoint[]): Promise<GeoPoint[] | null> {
  if (points.length < 2) return null;
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${OSRM_URL}/${coords}?overview=full&geometries=geojson`, { signal: controller.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as OsrmBody;
    const line = body.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(line) || line.length < 2) return null;
    return line.map(([lng, lat]) => ({ lat, lng }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
