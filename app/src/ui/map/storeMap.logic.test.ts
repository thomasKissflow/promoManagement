import { describe, expect, it } from "vitest";
import { stores } from "@/seed/partners";
import { dodge, layoutStoreMap, legendSentence, type MapPoint } from "./storeMap.logic";

const pts = (partnerId?: string): MapPoint[] =>
  stores.filter((s) => partnerId === undefined || s.partnerId === partnerId).map((s) => ({ id: s.id, label: s.name, city: s.city, lat: s.lat, lng: s.lng, kind: "store" }));
const at = (l: ReturnType<typeof layoutStoreMap>, id: string) => l.points.find((p) => p.id === id);

describe("store map layout", () => {
  const palmgate = layoutStoreMap(pts("rp-palmgate"));

  it("keeps geography: east is right, north is up", () => {
    const abuDhabi = at(palmgate, "st-pg-al-reem");
    const rak = at(palmgate, "st-pg-rak");
    const alAin = at(palmgate, "st-pg-al-ain");
    expect(abuDhabi && rak && abuDhabi.x < rak.x).toBe(true);
    expect(rak && alAin && rak.y < alAin.y).toBe(true);
  });

  it("keeps every dot inside the box and no two dots overlapping", () => {
    for (const layout of [palmgate, layoutStoreMap(pts())]) {
      for (const p of layout.points) {
        expect(p.x).toBeGreaterThanOrEqual(layout.radius);
        expect(p.x).toBeLessThanOrEqual(layout.width - layout.radius);
        expect(p.y).toBeGreaterThanOrEqual(layout.radius);
        expect(p.y).toBeLessThanOrEqual(layout.height - layout.radius);
      }
      for (let i = 0; i < layout.points.length; i += 1)
        for (let j = i + 1; j < layout.points.length; j += 1) {
          const a = layout.points[i];
          const b = layout.points[j];
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * layout.radius);
        }
    }
  });

  it("labels each city once, the biggest first, with no two labels on top of each other", () => {
    expect(palmgate.cities.map((c) => [c.city, c.count])).toEqual([["Dubai", 8], ["Abu Dhabi", 2], ["Sharjah", 2], ["Al Ain", 1], ["Ras Al Khaimah", 1]]);
    const all = layoutStoreMap(pts());
    expect(all.cities.map((c) => c.city).sort()).toEqual(["Abu Dhabi", "Ajman", "Al Ain", "Dubai", "Ras Al Khaimah", "Sharjah"]);
    const box = (c: (typeof all.cities)[number]) => {
      const w = c.city.length * 6.6;
      const x0 = c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - w : c.x - w / 2;
      return { x0, x1: x0 + w, y0: c.y - 10, y1: c.y + 3 };
    };
    for (const layout of [palmgate, all])
      for (let i = 0; i < layout.cities.length; i += 1)
        for (let j = i + 1; j < layout.cities.length; j += 1) {
          const a = box(layout.cities[i]);
          const b = box(layout.cities[j]);
          expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
        }
  });

  it("counts the dots it nudged and leaves lone stores where they are", () => {
    expect(palmgate.nudged).toBeGreaterThan(0);
    expect(at(palmgate, "st-pg-rak")?.nudged).toBe(false);
    expect(at(palmgate, "st-pg-al-ain")?.nudged).toBe(false);
  });

  it("draws half-degree lines and handles an empty or single-store map", () => {
    expect(palmgate.graticule.length).toBeGreaterThan(2);
    expect(layoutStoreMap([])).toMatchObject({ points: [], cities: [] });
    const one = layoutStoreMap(pts().slice(0, 1));
    expect(one.points[0]).toMatchObject({ x: 280, y: 190, nudged: false });
  });

  it("splits two stores at the same spot deterministically", () => {
    const a = [{ x: 10, y: 10 }, { x: 10, y: 10 }];
    const b = [{ x: 10, y: 10 }, { x: 10, y: 10 }];
    dodge(a, 12, { width: 100, height: 100, margin: 5 });
    dodge(b, 12, { width: 100, height: 100, margin: 5 });
    expect(a).toEqual(b);
    expect(Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)).toBeGreaterThanOrEqual(12);
  });
});

describe("legend sentence", () => {
  it("counts each kind in the legend's order and skips the empty ones", () => {
    const legend = [{ key: "verified", label: "verified" }, { key: "issue", label: "issue" }, { key: "missed", label: "visit missed" }, { key: "not_visited", label: "not yet visited" }];
    const points = [...Array(12).fill({ kind: "verified" }), { kind: "issue" }, { kind: "not_visited" }];
    expect(legendSentence(points, legend)).toBe("12 verified, 1 issue, 1 not yet visited");
  });
});
