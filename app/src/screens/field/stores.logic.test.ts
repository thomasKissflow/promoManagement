import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { storesView } from "./stores.logic";

describe("storesView", () => {
  const w = buildSeedWorld();
  const rows = storesView(w, "ps-joel", DEMO_DESIGN_NOW);

  it("lists exactly the stores ps-joel has a visit on record for, A to Z", () => {
    const expectedIds = [...new Set(w.storeVisits.filter((v) => v.merchandiserId === "ps-joel").map((v) => v.storeId))];
    expect(rows).toHaveLength(expectedIds.length);
    expect(new Set(rows.map((r) => r.storeId))).toEqual(new Set(expectedIds));
    expect(rows.map((r) => r.name)).toEqual([...rows.map((r) => r.name)].sort((a, b) => a.localeCompare(b)));
    expect(rows.every((r) => r.area.length > 0)).toBe(true);
  });

  it("Deira, visited in August with a price-tag issue on its photo, shows a last visit but nothing scheduled today", () => {
    const deira = rows.find((r) => r.storeId === "st-pg-deira");
    expect(deira).toBeDefined();
    expect(deira?.lastVisitAt).not.toBeNull();
    expect(deira?.todayVisitId).toBeNull();
  });

  it("Mirdif, this promotion's store scheduled today, opens straight to that visit", () => {
    const mirdif = rows.find((r) => r.storeId === "st-pg-mirdif");
    expect(mirdif?.todayVisitId).toBe("VS-2026-0149-mirdif");
  });

  it("counts three stores with a visit scheduled today, matching the seed's own count", () => {
    const todayCount = w.storeVisits.filter((v) => v.merchandiserId === "ps-joel" && v.scheduledFor.startsWith(DEMO_DESIGN_NOW.slice(0, 10)) && v.status === "scheduled").length;
    expect(todayCount).toBe(3);
    expect(rows.filter((r) => r.todayVisitId !== null)).toHaveLength(3);
  });

  it("carries no open issues from a seed with no visit updates", () => {
    expect(rows.every((r) => r.openIssues === 0)).toBe(true);
  });
});
