import { describe, expect, it } from "vitest";
import { ACTIVITY_STAGE_CODES } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { activityGroup, isApprovedOrLater, isInMarket, isPastExecution, stageGroupOf } from "./index";

const w = buildSeedWorld();
const find = (id: string) => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(`missing ${id}`);
  return p;
};

describe("stage predicates (D62): where an activity stands, from its stage code", () => {
  it("groups every stage code", () => {
    expect(ACTIVITY_STAGE_CODES.every((c) => typeof stageGroupOf(c) === "string")).toBe(true);
    expect([stageGroupOf("ACT.EXEC_LATE"), stageGroupOf("ACT.R3"), stageGroupOf("ACT.ERP"), stageGroupOf("ACT.P_DISPUTE_L3"), stageGroupOf("ACT.CXL_FIN")]).toEqual(["in_market", "finance", "posting", "principal_acceptance", "off"]);
  });
  it("reads the seed activities on the spine: Summer Chill in market, 0145 at finance review, 0137 at review, 0168 cancelled", () => {
    expect([activityGroup(find("PRM-2026-0142")), activityGroup(find("PRM-2026-0145")), activityGroup(find("PRM-2026-0137")), activityGroup(find("PRM-2026-0131")), activityGroup(find("PRM-2026-0168"))]).toEqual([
      "in_market", "finance", "review", "closed", "off"
    ]);
    // The in-market set the Evidence Chaser works on: execution and proof overdue only.
    expect(w.promotions.filter(isInMarket).map((p) => p.id).sort()).toEqual(["PRM-2026-0142", "PRM-2026-0144", "PRM-2026-0147", "PRM-2026-0149", "PRM-2026-0150", "PRM-2026-0151"]);
    expect([isApprovedOrLater(find("PRM-2026-0161")), isApprovedOrLater(find("PRM-2026-0163")), isApprovedOrLater(find("PRM-2026-0168"))]).toEqual([true, false, false]);
    expect([isPastExecution(find("PRM-2026-0145")), isPastExecution(find("PRM-2026-0142"))]).toEqual([true, false]);
  });
});
