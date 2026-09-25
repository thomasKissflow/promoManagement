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
  it("rounds the pack amount to the fils", () => {
    const w2 = buildSeedWorld();
    const stl = (id: string, lineId: string, amount: number) => ({ id, claimId: "DN-PG-2291", allocations: [{ lineId, amount }], amount, approvedBy: { kind: "human" as const, personId: "ps-mariam" }, approvedAt: NOW_ISO, status: "approved" as const, erpPosting: "queued" as const, creditNoteId: `CN-${id}` });
    w2.settlements = [stl("STL-A", "DN-PG-2291-L4", 0.1), stl("STL-B", "DN-PG-2291-L1", 0.2)];
    const f = claimPackFigures(w2, "CP-2026-014");
    expect([f.amount, f.evidenceCoverage]).toEqual([0.3, 1]);
  });
  it("leaves out the lines of a void claim, even when a settlement names one", () => {
    const w2 = buildSeedWorld();
    const claim = w2.claims.find((c) => c.id === "DN-PG-2291");
    const line = w2.claimLines.find((l) => l.id === "DN-PG-2291-L4");
    if (claim === undefined || line === undefined) throw new Error("seed");
    w2.claims.push({ ...structuredClone(claim), id: "PG-VOID-1", status: "void" });
    w2.claimLines.push({ ...structuredClone(line), id: "PG-VOID-1-L1", claimId: "PG-VOID-1", acceptedAmount: 5_000 });
    w2.settlements.push({ id: "STL-V", claimId: "PG-VOID-1", allocations: [{ lineId: "PG-VOID-1-L1", amount: 5_000 }], amount: 5_000, approvedBy: { kind: "human", personId: "ps-mariam" }, approvedAt: NOW_ISO, status: "approved", erpPosting: "queued", creditNoteId: "CN-V" });
    expect(claimPackFigures(w2, "CP-2026-014")).toMatchObject({ amount: 300_200, settlementIds: ["STL-2026-0306", "STL-2026-0318"] });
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
