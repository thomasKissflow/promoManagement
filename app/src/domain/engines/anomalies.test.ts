import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { claimAnomalies, findDuplicateOf, lineAnomalies } from "./anomalies";

describe("anomaly rules on the seed", () => {
  const w = buildSeedWorld();
  const line = (id: string) => {
    const l = w.claimLines.find((x) => x.id === id);
    if (l === undefined) throw new Error(id);
    return l;
  };

  it("finds the duplicate on DN-PG-2291: line 5 repeats DN-PG-2244-L1 (AED 22,800)", () => {
    expect(findDuplicateOf(w, line("DN-PG-2291-L5"))?.id).toBe("DN-PG-2244-L1");
    expect(findDuplicateOf(w, line("DN-PG-2244-L1"))).toBeNull();
    expect(claimAnomalies(w, "DN-PG-2291")).toEqual([
      { kind: "duplicate", claimLineId: "DN-PG-2291-L5", relatedLineId: "DN-PG-2244-L1", amount: 22_800, message: "Repeats DN-PG-2244-L1 (PG-PO-7731): the same SKU, quantity 3,800 and AED 22,800 were already claimed on DN-PG-2244." }
    ]);
  });
  it("flags claims above a plan-capped quantity, with the excess as the value at risk", () => {
    expect(lineAnomalies(w, "DN-PG-2263-L1")).toEqual([{ kind: "over_cap", claimLineId: "DN-PG-2263-L1", relatedLineId: null, amount: 2_200, message: "30 sessions claimed; the plan covers 28." }]);
    expect(lineAnomalies(w, "SQ-DN-3290-L1").map((a) => [a.kind, a.amount])).toEqual([["over_cap", 6_000]]);
    expect(lineAnomalies(w, "DF-CLM-0590-L2").map((a) => [a.kind, a.amount])).toEqual([["over_cap", 3_400]]);
  });
  it("finds nothing else across the 26 seed lines", () => {
    const all = w.claimLines.flatMap((l) => lineAnomalies(w, l.id)).map((a) => a.claimLineId);
    expect(all).toEqual(["DF-CLM-0590-L2", "DN-PG-2263-L1", "SQ-DN-3290-L1", "DN-PG-2291-L5"]);
  });
});

describe("anomaly rules on edited lines", () => {
  it("flags a claim period outside the promotion window", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0612-L1");
    if (l === undefined) throw new Error("seed");
    l.periodEnd = "2026-09-20T00:00:00+04:00";
    expect(lineAnomalies(w, l.id).map((a) => a.kind)).toEqual(["off_period"]);
  });
  it("flags an unknown SKU and a line with no plan line", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0613-L1");
    if (l === undefined) throw new Error("seed");
    l.skuId = "sku-missing";
    expect(lineAnomalies(w, l.id).map((a) => [a.kind, a.message])).toEqual([["unknown_sku", "SKU sku-missing is not in the catalogue."]]);
    l.skuId = "sku-hc-mg1";
    l.promotionLineIds = [];
    expect(lineAnomalies(w, l.id).map((a) => a.kind)).toEqual(["not_in_plan", "unknown_sku"]);
  });
  it("ignores a repeat whose earlier claim was voided", () => {
    const w = buildSeedWorld();
    const c = w.claims.find((x) => x.id === "DN-PG-2244");
    if (c === undefined) throw new Error("seed");
    c.status = "void";
    expect(claimAnomalies(w, "DN-PG-2291")).toEqual([]);
  });
});
