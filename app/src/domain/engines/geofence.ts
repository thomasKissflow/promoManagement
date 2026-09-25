// Geofence (F6 rules half): photo location vs store coordinates, and capture time inside the promotion window.
import type { Promotion } from "@/domain/types";
import { inWindow } from "./common";

export const EARTH_RADIUS_M = 6_371_000;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in metres (haversine). */
export function haversineMetres(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export interface GeofenceResult {
  distanceM: number;
  radiusM: number;
  /** Inside when the distance is at most the radius (Policy.geofenceRadiusM). */
  verdict: "inside" | "outside";
}

export function geofenceCheck(photo: LatLng, store: LatLng, radiusM: number): GeofenceResult {
  const distanceM = haversineMetres(photo, store);
  return { distanceM, radiusM, verdict: distanceM <= radiusM ? "inside" : "outside" };
}

/** F6: the photo's timestamp must fall inside the promotion window (inclusive end day). */
export function capturedInWindow(capturedAt: string, p: Pick<Promotion, "start" | "end">): boolean {
  return inWindow(capturedAt, p.start, p.end);
}
