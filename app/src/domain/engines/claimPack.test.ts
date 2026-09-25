import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { claimPackFigures } from "./claimPack";

const NOW_ISO = "2026-09-24T09:00:00+04:00";

describe("claimPackFigures", () => {
  const w = buildSeedWorld();
  it("reproduces the amounts fixed on the submitted packs", () => {
    for (const id of ["CP-2026-011", "CP-2026-012", "CP-2026-013"]) {
      const pack = w.claimPacks.find((p) => p.id === id);
      expect(claimPackFigures(w, id).amount, id).toBe(pack?.amount);
    }
    expect(claimPackFigures(w, "CP-2026-012").byMechanic).toEqual([{ mechanicId: "mech-price-off", amount: 119_700 }, { mechanicId: "mech-display", amount: 104_000 }, { mechanicId: "mech-flyer", amount: 8_000 }]);
  });
  it("gives the Summer Chill draft a live AED 300,200 (price-off settled so far), fully evidenced", () => {
    expect(claimPackFigures(w, "CP-2026-014")).toEqual({ claimPackId: "CP-2026-014", amount: 300_200, byMechanic: [{ mechanicId: "mech-price-off", amount: 300_200 }], evidenceCoverage: 1, meetsCoveragePolicy: true, settlementIds: ["STL-2026-0306", "STL-2026-0318"] });
  });
  it("counts only the evidenced part of a settled line", () => {
    const w2 = buildSeedWorld();
    w2.settlements.push({ id: "STL-T", claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 168_000 }], amount: 168_000, approvedBy: { kind: "human", personId: "ps-mariam" }, approvedAt: NOW_ISO, status: "approved", erpPosting: "queued", creditNoteId: "CN-T" });
    const f = claimPackFigures(w2, "CP-2026-014");
    expect(f.amount).toBe(468_200);
    expect(f.evidenceCoverage).toBe(0.9231);
    expect(f.meetsCoveragePolicy).toBe(true);
    expect(claimPackFigures(w2, "CP-2026-014", 0.95).meetsCoveragePolicy).toBe(false);
  });
});
