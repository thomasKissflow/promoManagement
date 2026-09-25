import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { capturedInWindow, geofenceCheck, haversineMetres } from "./geofence";

const AL_BARSHA = { lat: 25.1136, lng: 55.2003 };

describe("geofence", () => {
  it("measures great-circle distance in metres", () => {
    expect(haversineMetres(AL_BARSHA, AL_BARSHA)).toBe(0);
    // 0.001° of latitude is about 111 m anywhere.
    expect(haversineMetres(AL_BARSHA, { lat: 25.1146, lng: 55.2003 })).toBeCloseTo(111.19, 1);
  });
  it("puts a photo at the store inside and one 300 m away outside a 150 m radius", () => {
    expect(geofenceCheck({ lat: 25.1137, lng: 55.2004 }, AL_BARSHA, 150).verdict).toBe("inside");
    const far = geofenceCheck({ lat: 25.1163, lng: 55.2003 }, AL_BARSHA, 150);
    expect(far.verdict).toBe("outside");
    expect(Math.round(far.distanceM)).toBe(300);
  });
  it("counts a photo exactly on the radius as inside", () => {
    const d = haversineMetres(AL_BARSHA, { lat: 25.1146, lng: 55.2003 });
    expect(geofenceCheck({ lat: 25.1146, lng: 55.2003 }, AL_BARSHA, d).verdict).toBe("inside");
  });
  it("agrees with every geofence verdict and capture time stored in the seed", () => {
    const w = buildSeedWorld();
    const radius = w.policies[0].geofenceRadiusM;
    for (const e of w.evidence) {
      const store = w.stores.find((s) => s.id === e.storeId);
      const promo = w.promotions.find((p) => p.id === e.promotionId);
      if (store === undefined || promo === undefined) throw new Error(e.id);
      expect(geofenceCheck(e, store, radius).verdict, e.id).toBe(e.geofence);
      expect(capturedInWindow(e.capturedAt, promo), e.id).toBe(true);
    }
    expect(capturedInWindow("2026-09-01T00:00:00+04:00", { start: "2026-07-01T00:00:00+04:00", end: "2026-08-31T00:00:00+04:00" })).toBe(false);
  });
});
