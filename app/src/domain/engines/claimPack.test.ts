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
  // story-01: the overnight set STL-2026-0318 (277,400) was reversed before posting, so it settles nothing (D67/D74),
  // whatever its legacy status still reads; only the August round (22,800) counts. Was 300,200 with STL-2026-0318.
  it("gives the Summer Chill draft a live AED 22,800 (price-off settled so far; the set reversed before posting settles nothing), fully evidenced", () => {
    expect(claimPackFigures(w, "CP-2026-014")).toEqual({ claimPackId: "CP-2026-014", amount: 22_800, byMechanic: [{ mechanicId: "mech-price-off", amount: 22_800 }], evidenceCoverage: 1, meetsCoveragePolicy: true, settlementIds: ["STL-2026-0306"] });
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
    expect(claimPackFigures(w2, "CP-2026-014")).toMatchObject({ amount: 22_800, settlementIds: ["STL-2026-0306"] });
  });
  it("counts only the evidenced part of a settled line", () => {
    const w2 = buildSeedWorld();
    // L1–L3 (277,400) settle again with all of L4 (168,000), as a round would after the overnight set's reversal.
    const lines = [{ lineId: "DN-PG-2291-L1", amount: 99_400 }, { lineId: "DN-PG-2291-L2", amount: 78_000 }, { lineId: "DN-PG-2291-L3", amount: 100_000 }, { lineId: "DN-PG-2291-L4", amount: 168_000 }];
    w2.settlements.push({ id: "STL-T", claimId: "DN-PG-2291", allocations: lines, amount: 445_400, approvedBy: { kind: "human", personId: "ps-mariam" }, approvedAt: NOW_ISO, status: "approved", erpPosting: "queued", creditNoteId: "CN-T" });
    const f = claimPackFigures(w2, "CP-2026-014");
    expect(f.amount).toBe(468_200);
    expect(f.evidenceCoverage).toBe(0.9231);
    expect(f.meetsCoveragePolicy).toBe(true);
    expect(claimPackFigures(w2, "CP-2026-014", 0.95).meetsCoveragePolicy).toBe(false);
  });
  it("never counts a posting set reversed before posting, whatever its legacy status reads (story-01, D74)", () => {
    const w2 = buildSeedWorld();
    const set = w2.settlements.find((s) => s.id === "STL-2026-0318");
    expect([set?.status, set?.postingSet?.parkStatus]).toEqual(["approved", "reversed"]);
    expect(claimPackFigures(w2, "CP-2026-014").settlementIds).not.toContain("STL-2026-0318");
  });
});
