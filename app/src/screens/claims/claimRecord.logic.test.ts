import { describe, expect, it } from "vitest";
import { matchClaimLine } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { claimRecordView, linkModeFor, matchInputFrom, matchSummary, matchWouldChange, readByLabel, roundState } from "./claimRecord.logic";
import type { TradeActivity } from "@/domain/types";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const demo = () => createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });

describe("claimRecordView · the deduction record on the new spine (DN-PG-2291, Act 2)", () => {
  const w = buildSeedWorld();
  const v = claimRecordView(w, "DN-PG-2291");
  if (v === null || v.deduction === null) throw new Error("DN-PG-2291 missing");
  const d = v.deduction;

  it("reads the statement deduction: 5 lines, AED 468,200, totals agreeing, read by Claim Intake (AI + rules) at 94%", () => {
    expect([v.lines.length, v.claim.documentTotal, v.linesTotal, v.totalsAgree]).toEqual([5, 468_200, 468_200, true]);
    expect([d.stageLabel, d.channel, d.simulated, d.readBy]).toEqual(["Matching", "Statement deduction", false, { label: "Read by Claim Intake (AI + rules) · 94% at intake", ai: true }]);
    expect(d.steps.map((s) => [s.label, s.state])).toEqual([["Intake", "done"], ["Matching", "current"], ["Close the remainder", "next"], ["Closed", "next"]]);
    expect(v.extraction?.id).toBe("AI-EXN-DN-PG-2291");
  });
  it("shows the match evidence per line: L1–L3 at 1.00, L4 at 0.65 (the gate holds 36,000), L5 the duplicate of DN-PG-2244-L1", () => {
    expect(v.lines.map((l) => [l.recorded?.matchStatus, l.live?.status, l.live?.confidence])).toEqual([
      ["matched", "matched", 1], ["matched", "matched", 1], ["matched", "matched", 1], ["matched", "matched", 0.65], ["duplicate", "duplicate", null]
    ]);
    // The hard-filter trail: every activity of the account with a display line, the first filter each failed, and the one that passed.
    expect(v.lines[3].live?.candidates.map((c) => [c.activityId, c.rejected, c.confidence])).toEqual([
      ["PRM-2026-0133", "activity past finance review", null], ["PRM-2026-0142", null, 0.65], ["PRM-2026-0149", "brand not on the activity line or not under its principal", null],
      ["PRM-2026-0152", "activity not in market yet", null], ["PRM-2026-0153", "activity not in market yet", null], ["PRM-2026-0161", "period outside the activity window", null],
      ["PRM-2026-0172", "activity not yet approved", null], ["PRM-2027-0007", "activity not yet approved", null]
    ]);
    expect(v.lines[3].match.gate.heldAmount).toBe(36_000);
    expect(v.lines[4].live?.reason).toBe("Duplicate of DN-PG-2244-L1 (PG-PO-7731): the same invoice no., SKU, quantity 3,800, amount and period on DN-PG-2244.");
    for (const l of v.lines) expect(l.match.confidence).toBe(matchClaimLine(w, l.line.id).confidence);
  });
  it("records the Settler clearing the three price-off lines for posting (277,400 at 02:05), not settling them (D55)", () => {
    expect(v.clearedBySettler).toEqual({ lines: 3, amount: 277_400, at: "2026-09-24T02:05:00+04:00" });
    expect(v.lines.slice(0, 3).map((l) => l.decision?.byName)).toEqual(["Straight-Through Settler", "Straight-Through Settler", "Straight-Through Settler"]);
    expect(v.totals).toMatchObject({ claimed: 468_200, accepted: 277_400, settled: 0, undecided: 190_800 });
  });
  it("shows the old overnight settlement as Round 2 attempt 1, reversed before posting, its credit note void (D54, D76)", () => {
    expect(v.rounds.map((r) => [r.settlement.id, r.state, r.label, r.round, r.attempt, r.here, r.documents, r.creditNoteVoid])).toEqual([["STL-2026-0318", "reversed", "Reversed before posting", 2, 1, 277_400, 4, true]]);
    expect(v.rounds[0].reversalReason).toBe("Superseded by the rebase: cleared lines post at posting approval.");
    expect(roundState(w.settlements.find((s) => s.id === "STL-2026-0306") as never)).toBe("posted");
  });
  it("proposes the link to Summer Chill (Exception Queue Worker), M1 in the one-account demo, and holds the close until it is linked", () => {
    expect(d.classification).toBeNull();
    expect(d.link).toMatchObject({ state: "proposed", activity: { id: "PRM-2026-0142", stageLabel: "In execution" }, proposedBy: "Exception Queue Worker", mode: "M1", holders: "Rania Aziz", refusal: null });
    expect(d.link.modeNote).toBe("M1 · applied now because you are also the current assignee (one-account demo, D30).");
    expect(d.close).toMatchObject({ open: true, allowed: false, reason: "Link the matched lines to Summer Chill first: a closed deduction cannot link any more.", remainderTotal: 22_800, disputesToOpen: 1 });
    expect(d.close.remainder[0]).toMatchObject({ lineId: "DN-PG-2291-L5", status: "duplicate", route: { label: "Duplicate Deduction", owner: "the Commercial Finance queue", slaDays: 10 } });
  });
  it("offers Record the match: the rules' classification is Matched (445,400 matched, 22,800 duplicate, D58)", () => {
    expect(matchWouldChange(v)).toBe(true);
    expect(matchSummary(d.suggestion as NonNullable<typeof d.suggestion>)).toBe("AED 445,400 matched, AED 22,800 duplicate, AED 0 unmatched: Matched.");
    expect(matchInputFrom(d.suggestion as NonNullable<typeof d.suggestion>)).toMatchObject({ proposedActivityId: "PRM-2026-0142" });
  });
  it("walks Act 2 on the services: match recorded, linked (M1) to finance review, the remainder already disputed, closed", async () => {
    const svc = demo();
    const s0 = claimRecordView(svc.debugWorld(), "DN-PG-2291")?.deduction?.suggestion;
    if (s0 === null || s0 === undefined) throw new Error("no suggestion");
    const input = matchInputFrom(s0);
    await svc.claims.matchDeduction("DN-PG-2291", { by: mariam, lines: input.lines, proposedActivityId: input.proposedActivityId });
    const matched = claimRecordView(svc.debugWorld(), "DN-PG-2291");
    expect([matched?.deduction?.classification, matchWouldChange(matched as never)]).toEqual(["Matched", false]);
    const r = await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
    expect([r.mode, r.activity.tradeActivity.stageCode]).toEqual(["M1", "ACT.FIN"]);
    const linked = claimRecordView(svc.debugWorld(), "DN-PG-2291")?.deduction;
    expect(linked?.link).toMatchObject({ state: "applied", atFinanceReview: true, activity: { stageLabel: "Finance review" } });
    expect(linked?.close).toMatchObject({ allowed: true, reason: null });
    const closed = await svc.claims.closeDeduction("DN-PG-2291", { byPersonId: "ps-mariam", outcome: "dispute" });
    expect(closed.disputes.map((x) => [x.claimLineId, x.amount, x.reason])).toEqual([["DN-PG-2291-L5", 22_800, "duplicate"]]);
    expect(claimRecordView(svc.debugWorld(), "DN-PG-2291")?.deduction).toMatchObject({ stageCode: "DED.DONE", steps: [{ state: "done" }, { state: "done" }, { state: "done" }, { state: "done" }] });
  });
  it("reads the history: DN-PG-2244 linked and closed, its round 1 posted pre-rebase (22,800); an unknown id is null", () => {
    const h = claimRecordView(w, "DN-PG-2244");
    expect(h?.deduction).toMatchObject({ stageLabel: "Closed", link: { state: "applied" }, close: { open: false } });
    expect(h?.rounds.map((r) => [r.settlement.id, r.state, r.preRebase, r.here])).toEqual([["STL-2026-0306", "posted", true, 22_800]]);
    expect(h?.totals.settled).toBe(22_800);
    expect(claimRecordView(w, "DN/NOPE")).toBeNull();
  });
});

describe("a deduction at intake (the portal claim, D36, D65)", () => {
  it("shows the checks of the candidate the rules found (51,800 claimed against 46,928 calculated, confidence 0.80) and asks to match first", async () => {
    const svc = demo();
    const { INTAKE_SAMPLES, intakeInputOf } = await import("./deductionIntake.logic");
    await svc.claims.intakeDeduction(intakeInputOf(INTAKE_SAMPLES[1], "ps-mariam"), { kind: "agent", agent: "claim_intake" });
    const v = claimRecordView(svc.debugWorld(), "PC-PG-3001");
    expect(v?.deduction).toMatchObject({ stageLabel: "Intake", channel: "Portal claim", uploadedBy: "Faisal Qureshi", classification: null, link: { state: "none", refusal: "Match the lines first: matching proposes the activity." }, close: { open: false } });
    expect([v?.lines[0].live?.activityId, v?.lines[0].match.confidence, v?.lines[0].match.calc.expectedAmount, v?.lines[0].match.checks.amount]).toEqual(["PRM-2026-0149", 0.8, 46_928, "fail"]);
    expect(matchWouldChange(v as never)).toBe(true);
  });
});

describe("the reader and the hand-off, said honestly", () => {
  const w = buildSeedWorld();
  it("labels AI only where the model read the document (F7)", () => {
    expect([readByLabel({ intakeSource: "manual", intakeConfidence: null }), readByLabel({ intakeSource: "kissflow_native", intakeConfidence: 0.9 }), readByLabel({ intakeSource: "ai", intakeConfidence: null })]).toEqual([
      { label: "Typed by hand", ai: false }, { label: "Read by Kissflow's own document reader (rules)", ai: false }, { label: "Read by Claim Intake (AI + rules)", ai: true }
    ]);
    // A sample deduction read in the demo (no model call) says so and carries no AI chip (ui-3).
    expect(readByLabel({ intakeSource: "manual", intakeConfidence: null, deduction: { channel: "portal_claim" } })).toEqual({ label: "Simulated read: the sample's lines filled in, no model call", ai: false });
    expect(readByLabel({ intakeSource: "manual", intakeConfidence: null, deduction: { channel: "manual" } })).toEqual({ label: "Typed by hand", ai: false });
  });
  it("is M2 when the analyst holds nobody's session for the step (a separate Kissflow user), M1 when she holds the step", () => {
    const sc = w.promotions.find((p) => p.id === "PRM-2026-0142") as TradeActivity;
    const people = w.people.map((p) => ({ ...p, kissflowUserId: `kf-${p.id}` }));
    expect(linkModeFor(sc, { people })).toEqual({ mode: "M2", note: "M2 · recorded for Rania Aziz, who holds the activity's step; their next action applies it.", holders: "Rania Aziz" });
    const fin = w.promotions.find((p) => p.id === "PRM-2026-0145") as TradeActivity;
    expect(linkModeFor(fin, { people }).mode).toBe("M1");
  });
});
