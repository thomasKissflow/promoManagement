import { describe, expect, it } from "vitest";
import type { AgentPolicy, ClaimLine, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { undecidedAmount } from "../common";
import { alternatePlanLines, exceptionRecheck } from "./exceptionRecheck";
import { settleOrEscalate } from "./settler";

const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "exception_worker");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const recheck = (w: World, lineId: string, pol = policy(w)) => exceptionRecheck(w, lineId, pol);

describe("exceptionRecheck on DN-PG-2291", () => {
  const w = buildSeedWorld();
  it("escalates the duplicate with the earlier line flagged", () => {
    expect(recheck(w, "DN-PG-2291-L5")).toMatchObject({ outcome: "escalated", duplicateOfLineId: "DN-PG-2244-L1", resolution: null, escalatedTo: "claims" });
  });
  it("cannot resolve the display line: 3 stores lack proof and 27% over is far beyond the widened 3%", () => {
    const d = recheck(w, "DN-PG-2291-L4");
    expect(d).toMatchObject({ outcome: "escalated", resolution: null, confidence: 0.65, policyApplied: { widenedTolerancePct: 0.03 } });
    expect(d.reasons[0]).toBe("Evidence: 11 of 14 stores verified; 3 blocked (AED 36,000 held).");
  });
});

describe("exceptionRecheck resolutions", () => {
  it("resolves a price-off line 2.5% over by the widened tolerance", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DN-PG-2291-L3");
    if (l === undefined) throw new Error("seed");
    l.claimedAmount = 102_500;
    expect(recheck(w, l.id)).toMatchObject({ outcome: "done", resolution: "widened_tolerance", confidence: 1, reasons: ["AED 2,500 over is within the widened 3% tolerance."] });
  });
  it("resolves a line with no plan link by alternate key (same SKU on the promotion)", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DN-PG-2291-L1");
    if (l === undefined) throw new Error("seed");
    l.promotionLineIds = [];
    expect(alternatePlanLines(w, l)).toEqual(["PRM-2026-0142-L1"]);
    expect(recheck(w, l.id)).toMatchObject({ outcome: "done", resolution: "alternate_key", promotionLineIds: ["PRM-2026-0142-L1"], reasons: ["Matched to PRM-2026-0142-L1 by SKU or store."] });
  });
  it("does nothing when switched off", () => {
    const w = buildSeedWorld();
    expect(recheck(w, "DN-PG-2291-L4", policy(w, { enabled: false }))).toMatchObject({ outcome: "skipped", reasons: ["Switched off in the Agent console."] });
  });
  it("says why when a line is done without a resolution: it already passed every check", () => {
    const w = beforeOvernight();
    expect(recheck(w, "DN-PG-2291-L1")).toMatchObject({ outcome: "done", resolution: null, reasons: ["Every check passes without re-keying or a wider tolerance."] });
  });
});

/** DN-PG-2291 as the agents saw it overnight: read, nothing decided or settled yet. */
function beforeOvernight(): World {
  const w = buildSeedWorld();
  for (const l of w.claimLines.filter((x) => x.claimId === "DN-PG-2291")) Object.assign(l, { acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 });
  w.settlements = w.settlements.filter((s) => s.claimId !== "DN-PG-2291");
  return w;
}
const settlerPolicy = (w: World): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "straight_through_settler");
  if (p === undefined) throw new Error("seed");
  return p;
};
const line = (w: World, id: string): ClaimLine => {
  const l = w.claimLines.find((x) => x.id === id);
  if (l === undefined) throw new Error(id);
  return l;
};

describe("exceptionRecheck hands a resolved line to the Settler (BR9: one place enforces the limits)", () => {
  it("re-checks a price-off line 2.5% over to done, and the Settler then settles it", () => {
    const w = beforeOvernight();
    const l3 = line(w, "DN-PG-2291-L3");
    l3.claimedAmount = 102_500;
    const d = recheck(w, l3.id);
    expect(d).toMatchObject({ outcome: "done", resolution: "widened_tolerance", confidence: 1, anomalies: [], match: { claimLineId: l3.id, checks: { plan: "pass", evidence: "pass", erp: "pass", amount: "pass" }, confidence: 1, reasons: [] } });
    const s = settleOrEscalate({ match: d.match, anomalies: d.anomalies, undecidedAmount: undecidedAmount(l3), policy: settlerPolicy(w) });
    expect([s.action, s.amount, s.outcome]).toEqual(["settle", 102_500, "done"]);
  });
  it("re-checks the same over-claim on a 160,000 line to done, and the Settler escalates on its value limit", () => {
    const w = beforeOvernight();
    const plan = w.promotionLines.find((l) => l.id === "PRM-2026-0142-L3");
    if (plan === undefined) throw new Error("seed");
    // Re-planned at AED 12.48 a case (10,500 planned cases): the 12,500 cases sold make AED 156,000; 160,000 is 2.56% over.
    Object.assign(plan, { unitRate: 12.48, plannedSpend: 131_040 });
    const l3 = line(w, "DN-PG-2291-L3");
    l3.claimedAmount = 160_000;
    // The statement carries the larger line too (else over_claim_on_deduction: Σ matched above the statement amount).
    const dn = w.claims.find((c) => c.id === "DN-PG-2291");
    if (dn?.deduction !== undefined) dn.deduction.statementAmount = 528_200;
    const d = recheck(w, l3.id);
    expect(d).toMatchObject({ outcome: "done", resolution: "widened_tolerance", reasons: ["AED 4,000 over is within the widened 3% tolerance."], anomalies: [], match: { confidence: 1 } });
    const s = settleOrEscalate({ match: d.match, anomalies: d.anomalies, undecidedAmount: undecidedAmount(l3), policy: settlerPolicy(w) });
    expect(s).toMatchObject({ action: "escalate", escalatedTo: "claims", reasons: ["AED 160,000 is above the AED 150,000 limit."] });
  });
  it("hands over the spine anomalies too: a line whose activity is already claimed through execution never reaches a clearing (logic-03)", () => {
    const w = buildSeedWorld();
    const l1 = line(w, "DF-CLM-0612-L1");
    Object.assign(l1, { acceptedAmount: 0 });
    const exec = w.promotionLines.find((l) => l.id === "PRM-2026-0147-L1");
    if (exec?.tradeLine === undefined) throw new Error("seed");
    exec.tradeLine.claim = { ...exec.tradeLine.claim, claimAmountGross: 48_300, customerInvoiceNo: "DF-0612-1" };
    const d = recheck(w, l1.id);
    expect(d.anomalies.map((a) => a.kind)).toContain("already_claimed_execution");
    expect(settleOrEscalate({ match: d.match, anomalies: d.anomalies, undecidedAmount: undecidedAmount(l1), policy: settlerPolicy(w) }).action).toBe("escalate");
  });
  it("hands over the anomalies that still block an escalated line", () => {
    const w = buildSeedWorld();
    const d = recheck(w, "DN-PG-2291-L5");
    expect(d.anomalies.map((a) => a.kind)).toContain("duplicate");
    expect(d.match.duplicateOfLineId).toBe("DN-PG-2244-L1");
  });
});
