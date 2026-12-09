/**
 * Thin wrapper around Leaflet for the Routes page. Leaflet (and its CSS) is
 * imported dynamically here, so it only ships in the Routes chunk and never
 * loads on the other pages — or in tests, which mock this module.
 */
import { SHOP_GEO, type GeoPoint } from "@barberbot/shared";
import type * as LeafletNS from "leaflet";

export interface RouteMap {
  addMarker(point: GeoPoint, label: string): void;
  addPolyline(points: GeoPoint[]): void;
  addStraightSegments(points: GeoPoint[]): void;
  fit(): void;
  destroy(): void;
}

/** The leaflet module, imported dynamically so it ships only in the Routes chunk. */
type Leaflet = typeof LeafletNS;

async function loadLeaflet(): Promise<Leaflet> {
  await import("leaflet/dist/leaflet.css");
  return import("leaflet");
}

/** Satellite (Esri World Imagery) tile map centered on the shop. */
export async function createRouteMap(el: HTMLElement): Promise<RouteMap> {
  const L = await loadLeaflet();
  const map = L.map(el, { scrollWheelZoom: false }).setView([SHOP_GEO.lat, SHOP_GEO.lng], 13);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
  }).addTo(map);

  const markers: LeafletNS.Marker[] = [];
  let destroyed = false;
  const guard = <T,>(fn: () => T): T | undefined => (destroyed ? undefined : fn());

  return {
    addMarker: (point, label) =>
      guard(() => {
        markers.push(L.marker([point.lat, point.lng], { title: label }).addTo(map).bindTooltip(label));
      }),
    addPolyline: (points) =>
      guard(() => {
        L.polyline(points.map((p) => [p.lat, p.lng] as [number, number]), { color: "#FDE047", weight: 4 })
          .addTo(map)
          .bringToBack();
      }),
    addStraightSegments: (points) =>
      guard(() => {
        let prev: GeoPoint | undefined;
        for (const point of points) {
          if (prev) {
            L.polyline(
              [
                [prev.lat, prev.lng],
                [point.lat, point.lng],
              ] as [number, number][],
              { color: "#FDE047", weight: 3, dashArray: "6 6" },
            )
              .addTo(map)
              .bringToBack();
          }
          prev = point;
        }
      }),
    fit: () =>
      guard(() => {
        if (markers.length === 0) return;
        map.fitBounds(L.featureGroup(markers).getBounds().pad(0.25));
      }),
    destroy: () => {
      destroyed = true;
      map.remove();
    },
  };
}
