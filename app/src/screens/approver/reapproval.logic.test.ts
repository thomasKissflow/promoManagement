import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { trailOf } from "../shared/approval.logic";
import { freshServices, mariam } from "../shared/flows.testkit";
import { historyView } from "./history.logic";
import { REAPPROVAL_MARKER, reapprovalQueue, reapprovalSelection } from "./reapproval.logic";

describe("re-approvals after a finance change (D49, D82)", () => {
  it("0145 returned for a co-funding change (60 → 50): level 2 of record re-approves, marked, beside the open master data arm", async () => {
    const svc = freshServices();
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction", "cofunding_change"], comments: "Co-funding should be 50%" });
    expect(reapprovalQueue(svc.debugWorld())).toEqual([]);
    await svc.tradeActivities.financeReturn("PRM-2026-0145", { byPersonId: "ps-omar", cofundingPct: 50 });
    const w = svc.debugWorld();
    expect(reapprovalQueue(w).map((i) => [i.id, i.stage, i.level, i.approverNames])).toEqual([["PRM-2026-0145", "ACT.R2", 2, ["Khalid Nasser"]]]);
    const r = reapprovalSelection(w, "PRM-2026-0145", "ps-tariq");
    expect(REAPPROVAL_MARKER).toBe("Re-approval after a finance change");
    expect(r).toMatchObject({ stage: "ACT.R2", level: 2, cofunding: { initial: 60, now: 50 }, otherArms: ["Master data correction"] });
    expect(r?.acting).toMatchObject({ personId: "ps-khalid", self: false });
    expect(r?.check?.allowed).toBe(true);
    expect(r?.next).toBe("This closes the re-approval arm; the join waits for Master data correction.");
  });

  it("Khalid's re-approval of 0145 joins his History and the approval trail (D113)", async () => {
    const svc = freshServices();
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction", "cofunding_change"], comments: "Co-funding should be 50%" });
    await svc.tradeActivities.financeReturn("PRM-2026-0145", { byPersonId: "ps-omar", cofundingPct: 50 });
    await svc.tradeActivities.reapprove("PRM-2026-0145", { byPersonId: "ps-khalid" });
    const w = svc.debugWorld();
    const h = historyView(w, "ps-khalid");
    // His level-2 approval of record from the seed and the re-approval just made, newest first.
    expect(h.rows.filter((r) => r.promotionId === "PRM-2026-0145").map((r) => [r.outcome, r.reapproval, r.at])).toEqual([
      ["Re-approved at level 2", true, DEMO_DESIGN_NOW],
      ["Approved at level 2", false, "2026-06-06T16:00:00+04:00"]
    ]);
    const p = w.promotions.find((x) => x.id === "PRM-2026-0145");
    if (p === undefined) throw new Error("PRM-2026-0145");
    expect(trailOf(w, p).filter((t) => t.at === DEMO_DESIGN_NOW).map((t) => [t.step, t.decision, t.byName])).toEqual([
      ["Finance review", "Master data correction + Co-funding change", "Mariam Saleh"],
      ["Re-approval · level 2 · Sales Manager", "Approved", "Khalid Nasser"]
    ]);
  });

  it("nothing to re-approve on an activity at a plain stage", () => {
    expect(reapprovalSelection(freshServices().debugWorld(), "PRM-2026-0145", "ps-tariq")).toBeNull();
  });
});
