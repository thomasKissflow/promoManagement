// The pure mapper, one test per agent (carry from 2C task 9): reasons become the note, what was done becomes the actions,
// confidence is stored as computed at the time of the run, and stores are named, never slugged.
import { describe, expect, it } from "vitest";
import {
  budgetGuardian, claimIntakeDecision, deadlineShepherd, defaultAgentPolicy, envelopeWithPlan, evidenceChaser, exceptionRecheck, lineAnomalies, matchClaimLine, reallocationCandidates, settleOrEscalate
} from "@/domain/engines";
import type { AgentPolicy, World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { nextCyclePlannerDecision, principalReporterDecision } from "./decisions";
import { nameRecords, toAgentRun, type RunContext } from "./toAgentRun";

const w = buildSeedWorld();
const policy = (agent: AgentPolicy["agent"]): AgentPolicy => w.agentPolicies.find((p) => p.agent === agent) ?? defaultAgentPolicy("claim_intake");
const names: Record<string, string> = Object.fromEntries([...w.stores, ...w.people, ...w.retailPartners, ...w.supportEnvelopes, ...w.promotions].map((x) => [x.id, x.name]));
const ctx: RunContext = { at: DEMO_DESIGN_NOW, trigger: { kind: "manual", event: "console.run_now" }, names };

describe("toAgentRun", () => {
  it("Claim Intake: the reader's confidence, the lines read and a void-claim undo", () => {
    const decision = claimIntakeDecision({ intakeConfidence: 0.94, promotionId: "PRM-2026-0142", documentTotal: 22_800, lineAmounts: [22_800], policy: policy("claim_intake") });
    const run = toAgentRun({ agent: "claim_intake", decision, document: "DN-PG-2305.pdf", partnerId: "rp-palmgate", claimId: "DN-PG-2305", lineIds: ["DN-PG-2305-L1"] }, ctx);
    expect(run).toMatchObject({
      agent: "claim_intake", outcome: "done", confidence: 0.94, escalatedTo: null, note: "Read 1 line; the totals agree.", policyApplied: { minExtractionConfidence: 0.85 },
      actions: ["Read 1 line from DN-PG-2305.pdf", "Created the claim and linked the promotion", "Handed the lines to matching"],
      recordsTouched: [{ kind: "claim", id: "DN-PG-2305" }, { kind: "claimLine", id: "DN-PG-2305-L1" }], undo: { kind: "void_claim", target: { kind: "claim", id: "DN-PG-2305" } },
      idempotencyKey: "claim_intake:DN-PG-2305", at: DEMO_DESIGN_NOW, model: null, tokens: null
    });
  });
  it("Exception Worker: an escalation keeps the seed's key, so the overnight escalation is not logged twice", () => {
    const decision = exceptionRecheck(w, "DN-PG-2291-L5", policy("exception_worker"));
    const run = toAgentRun({ agent: "exception_worker", decision, handoff: null }, ctx);
    expect(run).toMatchObject({ outcome: "escalated", escalatedTo: "claims", confidence: decision.confidence, undo: null, idempotencyKey: "exception_worker:DN-PG-2291-L5" });
    expect(run.actions).toEqual(["Re-checked with alternate keys and the widened tolerance", "Flagged a duplicate of DN-PG-2244-L1", "Escalated to the Claims Analyst with the rule reasons (the AI note is written when the line is opened)"]);
    expect(run.idempotencyKey).toBe(w.agentRuns.find((r) => r.id === "AR-EXC-DN-PG-2291-L5")?.idempotencyKey);
    expect(run.note).toBe(decision.reasons.join(" "));
  });
  it("Straight-Through Settler: the line cleared for posting (the decision of record) and a reopen-line undo; no settlement, no credit note (D29, D55)", () => {
    const decision = settleOrEscalate({ match: matchClaimLine(w, "DN-PG-2291-L4"), anomalies: lineAnomalies(w, "DN-PG-2291-L4"), undecidedAmount: 168_000, policy: policy("straight_through_settler") });
    const escalated = toAgentRun({ agent: "straight_through_settler", decision, claimId: "DN-PG-2291", cleared: null, handedOffBy: null }, ctx);
    expect(escalated).toMatchObject({ outcome: "escalated", confidence: 0.65, undo: null, actions: ["Escalated DN-PG-2291-L4 to the Claims Analyst"], idempotencyKey: "straight_through_settler:DN-PG-2291-L4" });
    expect(escalated.note).toContain("AED 168,000 is above the AED 150,000 limit.");
    const settle = { ...decision, action: "settle" as const, amount: 99_400, outcome: "done" as const, reasons: ["Confidence 1.00, evidence complete, AED 99,400 within the AED 150,000 limit."], escalatedTo: null, confidence: 1 };
    const cleared = toAgentRun({ agent: "straight_through_settler", decision: settle, claimId: "DN-PG-2291", cleared: { amount: 99_400, at: "2026-09-24T09:00:00+04:00" }, handedOffBy: "exception_worker" }, ctx);
    expect(cleared).toMatchObject({
      outcome: "done", confidence: 1, trigger: { kind: "event", event: "exception.resolved" }, undo: { kind: "reopen_line", target: { kind: "claimLine", id: "DN-PG-2291-L4" } },
      actions: ["Cleared AED 99,400 on DN-PG-2291-L4 for posting (the line decision of record)", "Left posting to finance review and Commercial Finance's posting approval (D29)"],
      recordsTouched: [{ kind: "claimLine", id: "DN-PG-2291-L4" }],
      idempotencyKey: "straight_through_settler:DN-PG-2291-L4:cleared:2026-09-24T09:00:00+04:00"
    });
    expect(cleared.actions.join(" ")).not.toMatch(/settled|credit note|posted/i);
  });
  it("Principal Reporter: a drafted pack for the Claims Analyst, a discard-draft undo, the narrative as a preview", () => {
    // Rebase T3.4b: the Reporter reads posted rounds (D54). 0144's overnight set was reversed before posting, so 0137 (two posted pre-rebase rounds) is the example.
    const decision = principalReporterDecision(w, "PRM-2026-0137", policy("principal_reporter"));
    const run = toAgentRun({ agent: "principal_reporter", decision, promotionName: "Summer Bars Sampling", principalId: "pr-orchardline", claimPackId: "CP-2026-015" }, ctx);
    expect(run).toMatchObject({ outcome: "done", escalatedTo: "claims", confidence: null, undo: { kind: "discard_draft", target: { kind: "claimPack", id: "CP-2026-015" } }, idempotencyKey: "principal_reporter:PRM-2026-0137:CP-2026-015" });
    expect(run.actions).toEqual(["Built spend by mechanic", "Collected the evidence gallery", "Drafted claim pack CP-2026-015 for Summer Bars Sampling", "Narrative: written by the model when the pack is opened"]);
    expect(run.note).toBe("Summer Bars Sampling has ended with AED 109,550 posted in 2 rounds. Evidence covers 100% of the posted spend, inside the 90% policy.");
    expect(principalReporterDecision(w, "PRM-2026-0144", policy("principal_reporter"))).toMatchObject({ action: "skip", reasons: ["Nothing is posted on Bars Back to School yet."] });
  });
  it("Next-Cycle Planner: an escalation to Trade Marketing when no envelope covers next year, keyed on the review", () => {
    const decision = nextCyclePlannerDecision(w, "SC-PRM-2026-0133", policy("next_cycle_planner"));
    const run = toAgentRun({ agent: "next_cycle_planner", decision, draftId: null }, ctx);
    expect(run).toMatchObject({
      outcome: "escalated", escalatedTo: "trade", undo: null, policyApplied: { maxEnvelopeShare: 0.3 }, idempotencyKey: "next_cycle_planner:SC-PRM-2026-0133:escalate:none",
      recordsTouched: [{ kind: "scorecard", id: "SC-PRM-2026-0133" }, { kind: "promotion", id: "PRM-2026-0133" }]
    });
    const drafted = toAgentRun({ agent: "next_cycle_planner", decision: { ...decision, action: "draft", outcome: "done", envelopeId: "env-orc-fy27h1" }, draftId: "PRM-2027-0009" }, ctx);
    expect(drafted.undo).toEqual({ kind: "discard_draft", target: { kind: "promotion", id: "PRM-2027-0009" } });
    expect(drafted.actions[1]).toBe("Fitted the mix inside Orchardline FY27 H1 Support and next year's window");
  });
  it("Budget Guardian: the proposal in the form the builder and Funds control read back, a release-hold undo on a hold", () => {
    const rh = w.promotions.find((p) => p.id === "PRM-2027-0007");
    if (rh === undefined) throw new Error("seed");
    const decision = budgetGuardian({ position: envelopeWithPlan(rh, w.supportEnvelopes, w), candidates: reallocationCandidates(w, rh.id, DEMO_DESIGN_NOW), policy: policy("budget_guardian") });
    const warn = toAgentRun({ agent: "budget_guardian", decision, promotionId: rh.id, hold: null }, ctx);
    expect(warn).toMatchObject({ outcome: "escalated", escalatedTo: "finance", undo: null, confidence: null, actions: ["Warned: envelope at 97% with this draft", "Proposed moving AED 40,000 from PRM-2026-0158-L12"] });
    expect(warn.recordsTouched).toEqual([{ kind: "promotion", id: rh.id }, { kind: "envelope", id: "env-hal-fy27h1" }, { kind: "promotionLine", id: "PRM-2026-0158-L12" }]);
    const held = toAgentRun({ agent: "budget_guardian", decision: { ...decision, action: "hold" }, promotionId: rh.id, hold: "held" }, ctx);
    expect([held.actions[0], held.undo]).toEqual(["Held the draft: envelope at 97% with it", { kind: "release_hold", target: { kind: "promotion", id: rh.id } }]);
  });
  it("Evidence Chaser: what it did store by store, named, keyed per day", () => {
    const p = w.promotions.find((x) => x.id === "PRM-2026-0149");
    if (p === undefined) throw new Error("seed");
    const decision = evidenceChaser(p, w, DEMO_DESIGN_NOW, policy("evidence_chaser"));
    const run = toAgentRun({ agent: "evidence_chaser", decision, applied: [{ storeId: "st-pg-mirdif", action: "nudge", visitId: "VS-2026-0149-mirdif", merchandiserId: "ps-joel", result: "nudged", reason: "Visit due today and no photo yet." }] }, ctx);
    expect(run).toMatchObject({ outcome: decision.outcome, confidence: null, undo: null, note: "Palmgate Mirdif: Visit due today and no photo yet.", actions: ["Pinned a nudge for Joel Fernandes: Palmgate Mirdif, visit due today and no photo yet."] });
    expect(run.recordsTouched).toEqual([{ kind: "promotion", id: "PRM-2026-0149" }, { kind: "storeVisit", id: "VS-2026-0149-mirdif" }]);
    expect(run.idempotencyKey).toMatch(/^evidence_chaser:PRM-2026-0149:2026-09-24:/);
  });
  it("Deadline Shepherd: reasons use store names, not slugs (2C carry)", () => {
    const decision = deadlineShepherd("PRM-2026-0153", w, "2026-09-27T18:00:00+04:00", policy("deadline_shepherd"));
    expect(decision.reasons.join(" ")).toContain("st-pg-marina");
    const run = toAgentRun({ agent: "deadline_shepherd", decision, partnerId: "rp-palmgate", readinessIds: ["RD-2026-0153-marina"] }, ctx);
    expect(run.note).toContain("Palmgate Dubai Marina is a tier A store.");
    expect(`${run.note} ${run.actions.join(" ")}`).not.toMatch(/st-[a-z]/);
    expect(run.actions).toEqual([
      "Locked the readiness window",
      "Listed the non-responders: Palmgate Jumeirah Village Circle, Palmgate Dubai Marina, Palmgate Al Nahda, Palmgate Al Ain, Palmgate Ras Al Khaimah",
      "Escalated Palmgate Dubai Marina (tier A) to Trade Marketing"
    ]);
    expect(run).toMatchObject({ outcome: "escalated", escalatedTo: "trade", undo: null, idempotencyKey: "deadline_shepherd:PRM-2026-0153:2026-09-24:lock" });
  });
  it("names stores in any sentence and leaves other ids alone", () => {
    expect(nameRecords("st-pg-marina and st-df-karama, not PRM-2026-0142-L1", names)).toBe("Palmgate Dubai Marina and Dunefresh Al Karama, not PRM-2026-0142-L1");
  });
});

// The decisions the runtime makes without a 2C engine function are pure too.
describe("the two drafting decisions", () => {
  it("never draft while switched off", () => {
    const off = (a: AgentPolicy["agent"]): AgentPolicy => ({ ...policy(a), enabled: false });
    expect(principalReporterDecision(w, "PRM-2026-0144", off("principal_reporter"))).toMatchObject({ outcome: "skipped", action: "skip" });
    expect(nextCyclePlannerDecision(w as World, "SC-PRM-2026-0133", off("next_cycle_planner"))).toMatchObject({ outcome: "skipped", action: "skip" });
  });
});
