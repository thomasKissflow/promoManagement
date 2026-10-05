import { describe, expect, it } from "vitest";
import { ACTIVITY_STAGE_CODES, type Promotion } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { legacyPairFor, pairAgrees, projectLegacy } from "./legacyStage";

const w = buildSeedWorld();
const get = (id: string): Promotion => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(`missing ${id}`);
  return structuredClone(p);
};

describe("the legacy pair, a projection of the stage code in one place (D62 as amended by D95)", () => {
  it("projects a pair for every stage code, and every seed activity agrees with its code", () => {
    for (const code of ACTIVITY_STAGE_CODES) expect(typeof legacyPairFor(code).status).toBe("string");
    expect(w.promotions.every(pairAgrees)).toBe(true);
    expect([legacyPairFor("ACT.FUNDS"), legacyPairFor("ACT.REQ", undefined, { sendBackCount: 1 }), legacyPairFor("ACT.DONE")]).toEqual([
      { stage: "approve", status: "pending_funds" }, { stage: "build", status: "sent_back" }, { stage: "closed", status: "closed" }
    ]);
    // An allowed current value is kept (the finer legacy split).
    expect(legacyPairFor("ACT.EXEC", { stage: "settle", status: "approved" })).toEqual({ stage: "settle", status: "approved" });
  });
  it("after a new-spine move the pair follows the code", () => {
    const p = get("PRM-2026-0163");
    if (p.tradeActivity === undefined) throw new Error("not an activity");
    p.tradeActivity.stageCode = "ACT.L1";
    projectLegacy(p);
    expect([p.stage, p.status]).toEqual(["approve", "pending_authority"]);
  });
  it("the pair never moves the code (fix-1): a legacy value written beside the code is projected back from it", () => {
    const p = get("PRM-2026-0163");
    const code = p.tradeActivity?.stageCode;
    p.status = "pending_authority";
    projectLegacy(p);
    expect([p.tradeActivity?.stageCode, p.status]).toEqual([code, legacyPairFor(code ?? "ACT.FUNDS").status]);
    const q = get("PRM-2026-0161");
    const was = q.tradeActivity?.stageCode;
    q.stage = "review";
    projectLegacy(q);
    expect([q.tradeActivity?.stageCode, q.tradeActivity?.reviewRequired, pairAgrees(q)]).toEqual([was, get("PRM-2026-0161").tradeActivity?.reviewRequired, true]);
  });
});
