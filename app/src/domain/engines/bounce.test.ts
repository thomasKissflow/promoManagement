import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { predictBounce } from "./bounce";

describe("predictBounce", () => {
  it("flags Ramadan Hydration's two stores without targets, the missing agreement and (advisory) the partner's commitment", () => {
    const r = predictBounce(buildSeedWorld(), "PRM-2027-0007");
    expect(r.storesWithoutTargets).toEqual(["st-pg-al-ain", "st-pg-rak"]);
    expect(r.flags.map((f) => [f.code, f.severity, f.refs[0]])).toEqual([
      ["missing_field", "blocking", "proposalAgreedAt"],
      ["missing_field", "advisory", "partnerCommitment"],
      ["store_without_target", "blocking", "st-pg-al-ain"],
      ["store_without_target", "blocking", "st-pg-rak"]
    ]);
    expect(r.willBounce).toBe(true);
  });
  it("clears once Rania records the agreement, Palmgate's slots and the two targets", () => {
    const w = buildSeedWorld();
    const p = w.promotions.find((x) => x.id === "PRM-2027-0007");
    if (p === undefined) throw new Error("seed");
    p.partnerCommitment = "14 gondola ends";
    p.proposalAgreedAt = "2026-09-24T11:00:00+04:00";
    for (const l of w.promotionLines) if (l.promotionId === p.id && l.mechanicId === "mech-display" && l.targetQty === null) l.targetQty = 600;
    expect(predictBounce(w, p.id)).toEqual({ flags: [], storesWithoutTargets: [], willBounce: false });
  });
  it("marks a spend far from similar promotions as advisory", () => {
    const r = predictBounce(buildSeedWorld(), "PRM-2026-0158");
    const outlier = r.flags.find((f) => f.code === "spend_outlier");
    expect(outlier).toMatchObject({ severity: "advisory", message: "Planned spend is far from the AED 170,000 median of similar promotions.", refs: ["PRM-2026-0131", "PRM-2026-0135", "PRM-2026-0144", "PRM-2026-0147"] });
  });
  it("catches mechanic mismatches: a SKU of another brand, free goods off unit cost, display with no store", () => {
    const w = buildSeedWorld();
    const line = (id: string) => {
      const l = w.promotionLines.find((x) => x.id === id);
      if (l === undefined) throw new Error(id);
      return l;
    };
    line("PRM-2027-0007-L15").skuId = "sku-oc-ss150";
    line("PRM-2027-0007-L18").unitRate = 39;
    line("PRM-2027-0007-L1").storeId = null;
    const codes = predictBounce(w, "PRM-2027-0007").flags.filter((f) => f.code === "mechanic_mismatch").map((f) => [f.message, f.refs[0]]);
    expect(codes).toEqual([
      ["Display support is planned per store.", "PRM-2027-0007-L1"],
      ["The SKU belongs to another brand.", "PRM-2027-0007-L15"],
      ["Free goods must be valued at the SKU's unit cost.", "PRM-2027-0007-L18"]
    ]);
  });
  it("knows display and free goods by their claim rules, not their ids", () => {
    const w = buildSeedWorld();
    const rename: Record<string, string> = { "mech-display": "mech-gondola", "mech-foc": "mech-free-cases" };
    for (const m of w.mechanics) m.id = rename[m.id] ?? m.id;
    for (const l of w.promotionLines) l.mechanicId = rename[l.mechanicId] ?? l.mechanicId;
    for (const p of w.promotions) p.mechanicIds = p.mechanicIds.map((id) => rename[id] ?? id);
    const foc = w.promotionLines.find((l) => l.promotionId === "PRM-2027-0007" && l.mechanicId === "mech-free-cases");
    if (foc === undefined) throw new Error("seed");
    foc.unitRate = 39;
    const r = predictBounce(w, "PRM-2027-0007");
    expect(r.storesWithoutTargets).toEqual(["st-pg-al-ain", "st-pg-rak"]);
    expect(r.flags.filter((f) => f.code === "mechanic_mismatch").map((f) => [f.message, f.refs[0]])).toEqual([["Free goods must be valued at the SKU's unit cost.", foc.id]]);
  });
  it("requires lines and stores", () => {
    const w = buildSeedWorld();
    w.promotionLines = w.promotionLines.filter((l) => l.promotionId !== "PRM-2026-0174");
    const p = w.promotions.find((x) => x.id === "PRM-2026-0174");
    if (p === undefined) throw new Error("seed");
    p.storeIds = [];
    expect(predictBounce(w, p.id).flags.map((f) => f.refs[0])).toEqual(["proposalAgreedAt", "partnerCommitment", "lines", "storeIds"]);
  });
});
