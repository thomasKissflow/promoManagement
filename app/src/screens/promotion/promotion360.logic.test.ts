import { describe, expect, it } from "vitest";
import { envelopeWithPlan, executionStatus, upliftReview } from "@/domain/engines";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { promotion360View, tabsFor } from "./promotion360.logic";

describe("promotion360View", () => {
  const w = buildSeedWorld();
  const v = promotion360View(w, "PRM-2026-0142", DEMO_DESIGN_NOW);
  if (v === null) throw new Error("Summer Chill missing");

  it("tells Summer Chill's story: Halden × Palmgate, AED 420,000, price-off 252,000 and display 168,000", () => {
    expect([v.promotion.name, v.partnerName, v.principalName, v.promotion.plannedSpend]).toEqual(["Summer Chill", "Palmgate Hypermarkets", "Halden Beverages", 420_000]);
    expect(v.mix.map((m) => [m.mechanicId, m.spend])).toEqual([["mech-price-off", 252_000], ["mech-display", 168_000]]);
    expect(v.lines).toHaveLength(17);
  });
  it("computes the envelope, execution and review with the 2C engines", () => {
    expect(v.budget).toEqual(envelopeWithPlan(v.promotion, w.supportEnvelopes, w));
    expect(v.execution).toEqual(executionStatus(v.promotion, w.evidence, w.storeVisits));
    expect(v.review?.upliftPct).toBe(upliftReview(w, "PRM-2026-0142").upliftPct);
    expect(v.stage.current).toBe("claim");
    expect(v.stage.flags.execute).toMatchObject({ flag: "warn", note: "Evidence 11/14" });
  });
  it("puts both sides of the money in one ledger: 468,200 + 22,800 deducted by Palmgate, nothing claimed from Halden yet", () => {
    expect(v.ledger.retailer.deducted).toBe(468_200 + 22_800);
    expect(v.ledger.retailer.settled).toBe(277_400 + 22_800);
    expect(v.ledger.principal).toEqual({ claimed: 0, confirmed: 0, paid: 0 });
    expect(v.livePack).toMatchObject({ id: "CP-2026-014", status: "draft" });
    expect(v.claims.map((c) => c.claim.id)).toEqual(["DN-PG-2291", "DN-PG-2244"]);
    expect(v.verdict?.id).toBe("AI-RV-SC-PRM-2026-0142");
    expect(v.activity.length).toBeGreaterThan(3);
  });
  it("switches panels by role and returns null for an unknown promotion", () => {
    expect(tabsFor("principal")).not.toContain("approvals");
    expect(tabsFor("claims")[0]).toBe("claims");
    expect(tabsFor("trade")[0]).toBe("plan");
    expect([...tabsFor("trade")].sort()).toEqual([...tabsFor("claims")].sort());
    expect(promotion360View(w, "PRM-0000-0000", DEMO_DESIGN_NOW)).toBeNull();
  });
});
