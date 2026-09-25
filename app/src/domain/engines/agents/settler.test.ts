import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { lineAnomalies } from "../anomalies";
import { matchClaimLine } from "../matching";
import { settleOrEscalate } from "./settler";

/** The world as the Settler saw it overnight: DN-PG-2291 read, nothing decided or settled yet. */
function beforeOvernight(): World {
  const w = buildSeedWorld();
  for (const l of w.claimLines.filter((x) => x.claimId === "DN-PG-2291")) Object.assign(l, { acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 });
  w.settlements = w.settlements.filter((s) => s.claimId !== "DN-PG-2291");
  return w;
}
const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "straight_through_settler");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const decide = (w: World, lineId: string, pol = policy(w)) => {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(lineId);
  const undecided = line.claimedAmount - line.acceptedAmount - line.disputedAmount - line.recoveredAmount - line.writtenOffAmount;
  return settleOrEscalate({ match: matchClaimLine(w, lineId), anomalies: lineAnomalies(w, lineId), undecidedAmount: undecided, policy: pol });
};

describe("settleOrEscalate on DN-PG-2291", () => {
  const w = beforeOvernight();
  it("settles the three price-off lines straight through: AED 277,400", () => {
    const d = ["DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3"].map((id) => decide(w, id));
    expect(d.map((x) => [x.action, x.amount, x.outcome])).toEqual([["settle", 99_400, "done"], ["settle", 78_000, "done"], ["settle", 100_000, "done"]]);
    expect(d.reduce((a, x) => a + x.amount, 0)).toBe(277_400);
    expect(d[0].policyApplied).toEqual({ minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true });
  });
  it("escalates the display line to the Claims Analyst with every failed condition", () => {
    expect(decide(w, "DN-PG-2291-L4")).toMatchObject({
      action: "escalate",
      outcome: "escalated",
      escalatedTo: "claims",
      reasons: ["Confidence 0.65 is below 0.90.", "The evidence gate holds AED 36,000.", "AED 168,000 is above the AED 150,000 limit.", "The claimed amount is outside tolerance."]
    });
  });
  it("escalates the duplicate, naming the earlier deduction", () => {
    const d = decide(w, "DN-PG-2291-L5");
    expect(d.action).toBe("escalate");
    expect(d.reasons.at(-1)).toBe("Repeats DN-PG-2244-L1 (PG-PO-7731): the same SKU, quantity 3,800 and AED 22,800 were already claimed on DN-PG-2244.");
  });
});

describe("settleOrEscalate policy boundaries", () => {
  it("settles at exactly the value limit and escalates a dirham above it", () => {
    const w = beforeOvernight();
    expect(decide(w, "DN-PG-2291-L3", policy(w, { values: { minConfidence: 0.9, valueLimit: 100_000 } })).action).toBe("settle");
    expect(decide(w, "DN-PG-2291-L3", policy(w, { values: { minConfidence: 0.9, valueLimit: 99_999 } })).reasons).toEqual(["AED 100,000 is above the AED 99,999 limit."]);
  });
  it("skips when switched off or when nothing is left to decide", () => {
    const w = beforeOvernight();
    expect(decide(w, "DN-PG-2291-L1", policy(w, { enabled: false }))).toMatchObject({ action: "skip", outcome: "skipped", reasons: ["Switched off in the Agent console."] });
    expect(decide(buildSeedWorld(), "DN-PG-2291-L1")).toMatchObject({ action: "skip", reasons: ["Nothing on this line is left to decide."] });
  });
  it("uses the default policy values when the console has none", () => {
    const w = beforeOvernight();
    expect(decide(w, "DN-PG-2291-L1", policy(w, { values: {} })).policyApplied).toEqual({ minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true });
  });
});
