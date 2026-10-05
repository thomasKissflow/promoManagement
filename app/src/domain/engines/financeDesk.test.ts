// The finance review desk's line facts and the Settler's limit on real seed values (checklist T3.4-02, T3.4-08; D29, D55).
import { describe, expect, it } from "vitest";
import type { Actor, TradeActivity, World } from "@/domain/types";
import { demoFactory } from "@/services/factories";
import { POLICY_DEFAULTS } from "./agents/policy";
import { financeLinesOf, financeLineTotals, linkedDeductions, settlerFinanceVerdict } from "./financeDesk";

const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const act = (w: World, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;
const limits = POLICY_DEFAULTS.straight_through_settler;

describe("financeLinesOf · the claimed lines finance decides on", () => {
  it("0145 (seeded at finance review): SQ-DN-3290's line, 90,000 accepted and 6,000 in DSP-2026-030, confidence 0.80", () => {
    const w = demoFactory().make().debugWorld();
    const rows = financeLinesOf(w, act(w, "PRM-2026-0145"));
    expect(rows.map((r) => [r.lineId, r.claimed, r.accepted, r.disputed, r.held, r.state, r.confidence])).toEqual([["SQ-DN-3290-L1", 96_000, 90_000, 6_000, 0, "accepted", 0.8]]);
    expect(rows[0].openDisputeIds).toEqual(["DSP-2026-030"]);
    expect(rows[0].anomalies.map((a) => a.kind)).toEqual(["over_cap", "claim_above_amount_incl_tax"]);
    // An anomaly counts only while money on the line is undecided: here nothing is held.
    expect(rows[0].anomaly).toBe(false);
    expect(linkedDeductions(w, "PRM-2026-0145").map((c) => c.id)).toEqual(["SQ-DN-3290"]);
  });

  it("Summer Chill after Act 2 (lines decided, linked): 468,200 claimed, L4 132,000 accepted + 36,000 disputed, L5 the 22,800 duplicate", async () => {
    const svc = demoFactory().make();
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
    const w = svc.debugWorld();
    const rows = financeLinesOf(w, act(w, "PRM-2026-0142"));
    const sc = rows.filter((r) => r.claimId === "DN-PG-2291");
    expect(sc.map((r) => [r.lineId, r.state])).toEqual([["DN-PG-2291-L1", "accepted"], ["DN-PG-2291-L2", "accepted"], ["DN-PG-2291-L3", "accepted"], ["DN-PG-2291-L4", "accepted"], ["DN-PG-2291-L5", "disputed"]]);
    const t = financeLineTotals(sc);
    expect(t).toMatchObject({ claimed: 468_200, accepted: 409_400, disputed: 58_800, held: 0 });
    expect(sc.find((r) => r.lineId === "DN-PG-2291-L5")).toMatchObject({ duplicate: true, duplicateOfLineId: "DN-PG-2244-L1", matchStatus: "duplicate" });
    const v = settlerFinanceVerdict(w, act(w, "PRM-2026-0142"), w.policySettings, limits);
    expect(v.mayComplete).toBe(false);
    expect(v.reasons).toEqual(expect.arrayContaining(["Line DN-PG-2291-L5 is disputed.", "Line DN-PG-2291-L4: confidence 0.65 is below 0.90.", "Line DN-PG-2291-L4: AED 168,000 is above the AED 150,000 limit."]));
  });

  it("an activity claimed through execution with no claim yet has no lines; its proof is its own", () => {
    const w = demoFactory().make().debugWorld();
    expect(financeLinesOf(w, act(w, "PRM-2026-0149"))).toEqual([]);
  });
});

describe("settlerFinanceVerdict · the Settler completes finance review only within its limits (D29, D55)", () => {
  it("0144 after both overnight links (30,600 + 34,500, confidence 1.00): Send to posting, 'cleared for posting', never posted", async () => {
    const svc = demoFactory().make();
    await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
    await svc.claims.linkDeduction("DF-CLM-0614", { by: mariam, activityId: "PRM-2026-0144" });
    const w = svc.debugWorld();
    const a = act(w, "PRM-2026-0144");
    expect(a.tradeActivity.stageCode).toBe("ACT.FIN");
    const v = settlerFinanceVerdict(w, a, w.policySettings, limits);
    expect(v).toEqual({ mayComplete: true, decision: ["send_to_posting"], reasons: ["2 lines cleared for posting (AED 65,100)."] });
    // Above its value limit or under the policy switch it may not.
    expect(settlerFinanceVerdict(w, a, w.policySettings, { minConfidence: 0.9, valueLimit: 30_000 }).mayComplete).toBe(false);
    const off = w.policySettings.map((s) => (s.key === "settler.mayCompleteFinanceReview" ? { ...s, value: false } : s));
    expect(settlerFinanceVerdict(w, a, off, limits).reasons).toContain("The Settler may not complete finance review (policy).");
    // Never at posting approval.
    expect(settlerFinanceVerdict(w, a, w.policySettings, limits, "ACT.POST_APPR").mayComplete).toBe(false);
  });

  it("0145 at finance review: the open over-claim dispute, the anomalies and the 0.80 confidence keep it with the Claims Analyst", () => {
    const w = demoFactory().make().debugWorld();
    const v = settlerFinanceVerdict(w, act(w, "PRM-2026-0145"), w.policySettings, limits);
    expect(v.mayComplete).toBe(false);
    expect(v.reasons).toEqual(["Line SQ-DN-3290-L1 has AED 6,000 in an open dispute.", "Line SQ-DN-3290-L1 has an anomaly.", "Line SQ-DN-3290-L1: confidence 0.80 is below 0.90."]);
  });
  it("0145 with the confidence policy lowered to 0.80: the open dispute and the anomalies still keep it with the analyst (D55)", () => {
    const w = demoFactory().make().debugWorld();
    const v = settlerFinanceVerdict(w, act(w, "PRM-2026-0145"), w.policySettings, { ...limits, minConfidence: 0.8 });
    expect(v).toMatchObject({ mayComplete: false, decision: [] });
    expect(v.reasons).toEqual(["Line SQ-DN-3290-L1 has AED 6,000 in an open dispute.", "Line SQ-DN-3290-L1 has an anomaly."]);
  });
});
