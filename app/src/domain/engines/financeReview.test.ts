// Finance review: decision from line decisions, the comments rule, the arms, the loop, re-approval scope and the
// Settler's limit (T3.2-05), with Summer Chill's real lines.
import { describe, expect, it } from "vitest";
import type { FinanceDecision, TradeActivity } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { lineAnomalies } from "./anomalies";
import {
  agentMayActAt, checkFinanceDecision, cofundingInitialOnEntry, financeCommentsRequired, financeDecisionFor, financeLineState, financeOutcomesOf, financeRouting, reapprovalFlags, reapprovalSteps,
  settlerMayCompleteFinanceReview, type FinanceLineFacts
} from "./financeReview";
import { matchClaimLine } from "./matching";

const w = buildSeedWorld();
const sc = w.promotions.find((p) => p.id === "PRM-2026-0142") as TradeActivity;
const fact = (lineId: string, f: Partial<FinanceLineFacts>): FinanceLineFacts => ({ lineId, claimed: 0, accepted: 0, held: 0, disputed: 0, duplicate: false, claimChange: false, anomaly: false, ...f });

/** Act 2: Summer Chill's DN-PG-2291 lines as finance sees them after the link (the Settler cleared L1–L3 overnight). */
function act2Facts(): FinanceLineFacts[] {
  return w.claimLines.filter((l) => l.claimId === "DN-PG-2291").map((l) => {
    const m = matchClaimLine(w, l.id);
    const undecided = l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;
    return fact(l.id, {
      claimed: l.claimedAmount, accepted: l.acceptedAmount, held: undecided > 0 ? Math.min(undecided, m.gate.heldAmount) : 0, duplicate: l.match?.matchStatus === "duplicate",
      anomaly: lineAnomalies(w, l.id).length > 0 && l.match?.matchStatus !== "duplicate"
    });
  });
}

describe("the decision the line decisions imply", () => {
  it("Act 2: Summer Chill's is Insufficient proof + Send to posting (L1–L3 cleared, the gate holds 36,000 on L4, L5 is the duplicate)", () => {
    const facts = act2Facts();
    expect(facts.map(financeLineState)).toEqual(["accepted", "accepted", "accepted", "held", "disputed"]);
    expect(facts[3].held).toBe(36_000);
    const d = financeDecisionFor({ lines: facts });
    expect(d).toEqual(["insufficient_proof", "send_to_posting"]);
    expect(financeOutcomesOf(d)).toEqual(["send_to_posting", "insufficient_proof"]);
    expect(financeRouting(d)).toEqual({ arms: ["ACT.FIN_PROOF"], afterJoin: "ACT.POST_APPR" });
    expect(financeCommentsRequired(d)).toBe(true);
  });
  it("each outcome alone, and every combination: arms in parallel, the join back to finance review unless Send to posting", () => {
    expect(financeDecisionFor({ lines: [fact("a", { claimed: 10, accepted: 10 })] })).toEqual(["send_to_posting"]);
    expect(financeDecisionFor({ lines: [fact("a", { claimed: 10, held: 10 })] })).toEqual(["insufficient_proof"]);
    expect(financeDecisionFor({ lines: [fact("a", { claimed: 10, claimChange: true })] })).toEqual(["claim_change"]);
    expect(financeDecisionFor({ lines: [fact("a", { claimed: 10, accepted: 10 })], cofundingChange: true, masterDataIssues: ["Wrong settlement account."] })).toEqual(["master_data_correction", "cofunding_change", "send_to_posting"]);
    const cases: Array<[FinanceDecision[], string[], string]> = [
      [["send_to_posting"], [], "ACT.POST_APPR"],
      [["insufficient_proof"], ["ACT.FIN_PROOF"], "ACT.FIN"],
      [["master_data_correction"], ["ACT.FIN_MD"], "ACT.FIN"],
      [["claim_change"], ["ACT.FIN_RET"], "ACT.FIN"],
      [["cofunding_change"], ["ACT.FIN_RET"], "ACT.FIN"],
      [["claim_change", "cofunding_change"], ["ACT.FIN_RET"], "ACT.FIN"],
      [["insufficient_proof", "master_data_correction", "claim_change"], ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET"], "ACT.FIN"],
      [["insufficient_proof", "master_data_correction", "cofunding_change", "send_to_posting"], ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET"], "ACT.POST_APPR"]
    ];
    for (const [d, arms, after] of cases) expect(financeRouting(d), d.join("+")).toEqual({ arms, afterJoin: after });
  });
  it("shows the five list values as four outcomes (D57)", () => {
    expect(financeOutcomesOf(["claim_change"])).toEqual(["claim_or_cofunding_change"]);
    expect(financeOutcomesOf(["cofunding_change", "claim_change"])).toEqual(["claim_or_cofunding_change"]);
  });
});

describe("the submit check at finance review", () => {
  it("needs comments unless the decision is Send to posting alone, and is blocked while a cancellation is open", () => {
    const ta = sc.tradeActivity;
    expect(checkFinanceDecision(["send_to_posting"], null, ta)).toEqual({ ok: true, issues: [] });
    expect(checkFinanceDecision(["insufficient_proof", "send_to_posting"], "  ", ta).issues).toEqual(["Comments are required unless the decision is Send to posting alone."]);
    expect(checkFinanceDecision([], null, ta).issues).toEqual(["Choose at least one outcome."]);
    expect(checkFinanceDecision(["send_to_posting"], null, { cancellation: { ...ta.cancellation, activityCancelled: true } }).ok).toBe(false);
  });
  it("snapshots Cofunding_Initial on the first entry only", () => {
    expect(cofundingInitialOnEntry({ cofundingPct: 60, cofundingInitial: null })).toBe(60);
    expect(cofundingInitialOnEntry({ cofundingPct: 50, cofundingInitial: 60 })).toBe(60);
    expect(w.promotions.find((p) => p.id === "PRM-2026-0145")?.tradeActivity?.cofundingInitial).toBe(60);
  });
});

describe("re-approval scope (R1–R4) with the levels of record", () => {
  it("Summer Chill: R2 Khalid Nasser and R4 Tariq Al Mansoori; R1 and R3 are blank and skipped", () => {
    const flags = reapprovalFlags(sc.tradeActivity.cofundingPct, sc.tradeActivity.principalWorkspace);
    expect(flags).toEqual({ r3: true, r4: true });
    const steps = reapprovalSteps(sc.tradeActivity.levels, flags);
    expect(steps.map((s) => [s.stage, s.runs, s.personIds])).toEqual([["ACT.R1", false, []], ["ACT.R2", true, ["ps-khalid"]], ["ACT.R3", false, []], ["ACT.R4", true, ["ps-tariq"]]]);
    expect(steps.map((s) => w.people.find((p) => p.id === s.personIds[0])?.name ?? null)).toEqual([null, "Khalid Nasser", null, "Tariq Al Mansoori"]);
  });
  it("R3 runs when co-funding ≠ 100 or 100 without a workspace; R4 only when co-funding ≠ 100", () => {
    expect([reapprovalFlags(100, true), reapprovalFlags(100, false), reapprovalFlags(0, true)]).toEqual([{ r3: false, r4: false }, { r3: true, r4: false }, { r3: true, r4: true }]);
    const levels = [1, 2, 3, 4].map((level) => ({ level: level as 1 | 2 | 3 | 4, approverIds: [`p${level}`], escalationIds: [], slaBreached: false, approvedById: null, approvedAt: null }));
    expect(reapprovalSteps(levels, reapprovalFlags(100, true)).map((s) => s.runs)).toEqual([true, true, false, false]);
  });
});

describe("the Settler's limit (D29, D55)", () => {
  const settings = w.policySettings;
  it("completes finance review only at finance review with every claimed line cleared within its limits", () => {
    const clean = [fact("DF-CLM-0612-L1", { claimed: 48_300, accepted: 48_300 }), fact("DF-CLM-0615-L1", { claimed: 40_800, accepted: 40_800 })];
    const ok = settlerMayCompleteFinanceReview({ stageCode: "ACT.FIN", lines: clean, confidences: [1, 1], minConfidence: 0.9, valueLimit: 150_000, settings });
    expect(ok).toEqual({ mayComplete: true, decision: ["send_to_posting"], reasons: ["2 lines cleared for posting (AED 89,100)."] });
    expect(settlerMayCompleteFinanceReview({ stageCode: "ACT.EXEC", lines: clean, confidences: [1, 1], minConfidence: 0.9, valueLimit: 150_000, settings }).mayComplete).toBe(false);
  });
  it("never completes Summer Chill's review in Act 2: a held line and a duplicate", () => {
    const v = settlerMayCompleteFinanceReview({ stageCode: "ACT.FIN", lines: act2Facts(), confidences: [1, 1, 1, 0.65, 0], minConfidence: 0.9, valueLimit: 150_000, settings });
    expect(v.mayComplete).toBe(false);
    expect(v.reasons).toContain("Line DN-PG-2291-L4 is held.");
    expect(v.reasons).toContain("Line DN-PG-2291-L5 is disputed.");
  });
  it("respects the switch settler.mayCompleteFinanceReview", () => {
    const off = settings.map((s) => (s.key === "settler.mayCompleteFinanceReview" ? { ...s, value: false } : s));
    expect(settlerMayCompleteFinanceReview({ stageCode: "ACT.FIN", lines: [fact("x", { claimed: 1, accepted: 1 })], confidences: [1], minConfidence: 0.9, valueLimit: 150_000, settings: off }).reasons).toEqual(["The Settler may not complete finance review (policy)."]);
  });
  it("never lets an agent act at posting approval; the Settler may complete finance review and ERP posting", () => {
    expect(agentMayActAt("ACT.POST_APPR", "straight_through_settler")).toBe(false);
    expect([agentMayActAt("ACT.FIN", "straight_through_settler"), agentMayActAt("ACT.ERP", "straight_through_settler"), agentMayActAt("ACT.FIN", "exception_worker")]).toEqual([true, true, false]);
  });
});
