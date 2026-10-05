import { describe, expect, it } from "vitest";
import type { AgentPolicy, Promotion, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { evidenceChaser, proofDueFacts, proofDueNudge, proofOverdueMove } from "./evidenceChaser";

const DAWN = "2026-09-24T06:00:00+04:00";
const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "evidence_chaser");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const promo = (w: World, id: string): Promotion => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};

describe("evidenceChaser at 06:00 on the design day", () => {
  const w = buildSeedWorld();
  it("nudges Joel for Palmgate Mirdif, five days before Back to School Hair Care closes", () => {
    const d = evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w));
    expect(d).toMatchObject({ daysLeft: 5, outcome: "done", escalatedTo: null, policyApplied: { chaseDaysBefore: 5, escalateDaysBefore: 2 } });
    expect(d.stores).toEqual([{ storeId: "st-pg-mirdif", action: "nudge", visitId: "VS-2026-0149-mirdif", reason: "Visit due today and no photo yet." }]);
  });
  it("nudges the two Souqline pallet displays visited today", () => {
    expect(evidenceChaser(promo(w, "PRM-2026-0151"), w, DAWN, policy(w)).stores.map((s) => [s.storeId, s.action])).toEqual([["st-sq-al-quoz", "nudge"], ["st-sq-ras-al-khor", "nudge"]]);
  });
  it("skips promotions that are not in market or need no photos", () => {
    expect(evidenceChaser(promo(w, "PRM-2026-0142"), w, DAWN, policy(w)).reasons).toEqual(["The promotion is not in market."]);
    expect(evidenceChaser(promo(w, "PRM-2026-0150"), w, DAWN, policy(w)).reasons).toEqual(["No mechanic needs store photos."]);
  });
});

describe("evidenceChaser boundaries", () => {
  it("escalates to Trade Marketing at T−2 days, and re-plans a missed visit before that", () => {
    const w = buildSeedWorld();
    const p = promo(w, "PRM-2026-0149");
    expect(evidenceChaser(p, w, "2026-09-27T06:00:00+04:00", policy(w))).toMatchObject({ daysLeft: 2, outcome: "escalated", escalatedTo: "trade", stores: [{ storeId: "st-pg-mirdif", action: "escalate" }] });
    const visit = w.storeVisits.find((v) => v.id === "VS-2026-0149-mirdif");
    if (visit === undefined) throw new Error("seed");
    visit.status = "missed";
    expect(evidenceChaser(p, w, DAWN, policy(w)).stores[0]).toMatchObject({ action: "replan", reason: "The planned visit was missed." });
  });
  it("leaves a store alone while its visit is planned in time, and nudges once the window is near", () => {
    const w = buildSeedWorld();
    const visit = w.storeVisits.find((v) => v.id === "VS-2026-0149-mirdif");
    if (visit === undefined) throw new Error("seed");
    visit.scheduledFor = "2026-09-26T10:30:00+04:00";
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, "2026-09-20T06:00:00+04:00", policy(w))).toMatchObject({ daysLeft: 9, outcome: "skipped", stores: [] });
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w)).stores[0]).toMatchObject({ action: "nudge", reason: "The window closes in 5 days." });
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w, { enabled: false })).reasons).toEqual(["Switched off in the Agent console."]);
  });
  it("does not re-plan a visit at 10:00 on the window's last day: the last day is inside the window", () => {
    const w = buildSeedWorld();
    const visit = w.storeVisits.find((v) => v.id === "VS-2026-0149-mirdif");
    if (visit === undefined) throw new Error("seed");
    visit.scheduledFor = "2026-09-29T10:00:00+04:00";
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, "2026-09-20T06:00:00+04:00", policy(w))).toMatchObject({ daysLeft: 9, outcome: "skipped", stores: [] });
    visit.scheduledFor = "2026-09-30T09:00:00+04:00";
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, "2026-09-20T06:00:00+04:00", policy(w)).stores[0]).toMatchObject({ action: "replan", reason: "No visit is planned inside the window." });
  });
  it("says 1 day, not 1 days", () => {
    const w = buildSeedWorld();
    const visit = w.storeVisits.find((v) => v.id === "VS-2026-0149-mirdif");
    if (visit === undefined) throw new Error("seed");
    visit.scheduledFor = "2026-09-29T00:00:00+04:00";
    const d = evidenceChaser(promo(w, "PRM-2026-0149"), w, "2026-09-28T06:00:00+04:00", policy(w, { values: { chaseDaysBefore: 5, escalateDaysBefore: 0 } }));
    expect(d.stores[0]).toMatchObject({ action: "nudge", reason: "The window closes in 1 day." });
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, "2026-09-28T06:00:00+04:00", policy(w)).stores[0]).toMatchObject({ action: "escalate", reason: "No proof 1 day before the window closes." });
  });
  it("names stores in its reasons", () => {
    const w = buildSeedWorld();
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w)).reasons).toEqual(["Palmgate Mirdif: Visit due today and no photo yet."]);
  });
  it("knows a photo mechanic by its claim rule, not its id", () => {
    const w = buildSeedWorld();
    for (const m of w.mechanics) if (m.id === "mech-display") m.id = "mech-gondola";
    for (const l of w.promotionLines) if (l.mechanicId === "mech-display") l.mechanicId = "mech-gondola";
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w)).stores.map((s) => [s.storeId, s.action])).toEqual([["st-pg-mirdif", "nudge"]]);
  });
});

describe("proof due: the Chaser's nudge at zero lead time and the Shepherd's move (rebase T3.4)", () => {
  const w = buildSeedWorld();
  const act = (id: string) => promo(w, id) as TradeActivity;
  const shepherd = w.agentPolicies.find((x) => x.agent === "deadline_shepherd") as AgentPolicy;
  it("reads Proof_Due_Date as end + 5 grace days: Summer Chill was due 5 Sep, Back to School Hair Care is due 4 Oct", () => {
    expect(proofDueFacts(act("PRM-2026-0142"), w.promotionLines, 5, true)).toMatchObject({ due: "2026-09-05T00:00:00+04:00", claimedByDeduction: true });
    expect(proofDueFacts(act("PRM-2026-0142"), w.promotionLines, 5, false).linesWithoutProof).toHaveLength(17);
    expect(proofDueFacts(act("PRM-2026-0149"), w.promotionLines, 5, false).due).toBe("2026-10-04T00:00:00+04:00");
  });
  it("never nudges before the due date, and leaves an activity whose claim arrives by a deduction alone", () => {
    const hair = proofDueNudge(act("PRM-2026-0149"), proofDueFacts(act("PRM-2026-0149"), w.promotionLines, 5, false), DAWN, policy(w));
    expect(hair).toMatchObject({ action: "none", daysLeft: 10, reasons: ["Proof is due in 10 days: no nudge before the due date."] });
    expect(proofDueNudge(act("PRM-2026-0142"), proofDueFacts(act("PRM-2026-0142"), w.promotionLines, 5, true), DAWN, policy(w)).reasons).toEqual(["Its claim arrives by a deduction."]);
    expect(proofOverdueMove(act("PRM-2026-0142"), proofDueFacts(act("PRM-2026-0142"), w.promotionLines, 5, true), DAWN, shepherd).action).toBe("none");
  });
  it("on the due date nudges the initiator; once it has passed the Shepherd moves the activity to Proof overdue", () => {
    const f = proofDueFacts(act("PRM-2026-0149"), w.promotionLines, 5, false);
    expect(proofDueNudge(act("PRM-2026-0149"), f, "2026-10-04T06:00:00+04:00", policy(w))).toMatchObject({ action: "nudge", daysLeft: 0, reasons: ["Proof was due today (2026-10-04): 16 lines have no proof."] });
    expect(proofDueNudge(act("PRM-2026-0149"), f, "2026-10-03T23:00:00+04:00", policy(w)).action).toBe("none");
    expect(proofOverdueMove(act("PRM-2026-0149"), f, "2026-10-03T23:00:00+04:00", shepherd).action).toBe("none");
    expect(proofOverdueMove(act("PRM-2026-0149"), f, "2026-10-04T06:00:00+04:00", shepherd)).toMatchObject({ action: "move", reasons: ["Proof was due 2026-10-04 and 16 lines have none: moved to Proof overdue."] });
  });
});
