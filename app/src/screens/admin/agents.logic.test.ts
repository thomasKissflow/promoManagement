import { describe, expect, it } from "vitest";
import type { AgentRun } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { agentStats, consoleView, currentValues, parsePolicy, policyText, POLICY_FIELDS, toInput, undoState } from "./agents.logic";

const w = buildSeedWorld();
const run = (id: string): AgentRun => {
  const r = w.agentRuns.find((x) => x.id === id);
  if (r === undefined) throw new Error(id);
  return r;
};

describe("agent console", () => {
  it("shows all eight agents with their honest tag, and the Settler as the one agent that settles", () => {
    const v = consoleView(w, DEMO_DESIGN_NOW);
    expect(v.cards.map((c) => [c.meta.name, c.kind])).toEqual([
      ["Claim Intake", "ai+rules"],
      ["Exception Queue Worker", "ai+rules"],
      ["Straight-Through Settler", "rules"],
      ["Principal Reporter", "ai+rules"],
      ["Next-Cycle Planner", "ai+rules"],
      ["Budget Guardian", "ai+rules"],
      ["Evidence Chaser", "rules"],
      ["Deadline Shepherd", "rules"]
    ]);
    expect(v.cards.filter((c) => c.about.money === "settles").map((c) => c.key)).toEqual(["straight_through_settler"]);
    expect(v.totals.on).toBe(8);
  });
  it("computes success and override rates from the stored runs", () => {
    const s = agentStats([run("AR-SET-DN-PG-2291"), run("AR-EXC-DN-PG-2291-L4"), { ...run("AR-SET-DF-CLM-0615"), undoneAt: DEMO_DESIGN_NOW }]);
    expect(s).toEqual({ total: 3, done: 2, escalated: 1, skipped: 0, undone: 1, successRate: 2 / 3, overrideRate: 0.5 });
    expect(agentStats([])).toMatchObject({ successRate: null, overrideRate: null });
  });
  it("offers Undo only where the services will do it: never on a seeded intake whose claim has decisions", () => {
    // The overnight set STL-2026-0318 was reversed before posting (D54), so it settles nothing; the lines carry decisions.
    expect(undoState(run("AR-INT-DN-PG-2291"), w)).toEqual({ offered: false, why: "Its lines already have decisions" });
    // D55: the overnight Settler run reopens the lines it cleared while the deduction is unlinked at matching.
    expect(run("AR-SET-DN-PG-2291").undo).toEqual({ kind: "reopen_line", target: { kind: "claim", id: "DN-PG-2291" } });
    expect(undoState(run("AR-SET-DN-PG-2291"), w)).toEqual({ offered: true, why: null });
    // A pre-rebase round posted: reversing it is the ERP's.
    expect(undoState(run("AR-SET-DN-PG-2244"), w)).toEqual({ offered: false, why: "Posted to the ERP; reverse it there" });
    expect(undoState(run("AR-PRP-CP-2026-014"), w)).toEqual({ offered: true, why: null });
    expect(undoState(run("AR-EXC-DN-PG-2291-L4"), w)).toEqual({ offered: false, why: null });
    expect(undoState({ ...run("AR-SET-DN-PG-2291"), undoneAt: DEMO_DESIGN_NOW }, w)).toEqual({ offered: false, why: null });
    expect(undoState({ ...run("AR-EXC-DN-PG-2291-L4"), undo: { kind: "reopen_line", target: { kind: "claimLine", id: "DN-PG-2291-L4" } } }, w)).toEqual({ offered: false, why: "DN-PG-2291-L4 is not the Settler's decision (anymore); decide it on the record" });
    expect(undoState({ ...run("AR-EXC-DN-PG-2291-L4"), undo: { kind: "reopen_window", target: { kind: "claimLine", id: "DN-PG-2291-L4" } } }, w)).toEqual({ offered: false, why: "No automatic undo yet" });
    expect(undoState({ ...run("AR-BG-PRM-2027-0007"), undo: { kind: "release_hold", target: { kind: "promotion", id: "PRM-2027-0007" } } }, w)).toEqual({ offered: false, why: "No longer held" });
  });
  it("reads the Guardian's warn and hold from the one Policy record (M3)", () => {
    const pol = w.agentPolicies.find((p) => p.agent === "budget_guardian");
    expect(currentValues("budget_guardian", pol, { ...w.policies[0], envelopeWarnPct: 0.85 })).toEqual({ warnPct: 0.85, holdPct: 1, maxLineCutShare: 0.6 });
  });
  it("edits shares in percent and money in dirhams, within bounds, warn at or before hold", () => {
    const current = { minConfidence: 0.9, valueLimit: 150_000 };
    expect(POLICY_FIELDS.straight_through_settler.map((f) => toInput(f, current[f.key as keyof typeof current]))).toEqual(["90", "150000"]);
    expect(parsePolicy("straight_through_settler", { minConfidence: "92.5", valueLimit: "120,000" }, current)).toEqual({ values: { minConfidence: 0.925, valueLimit: 120_000 }, errors: {}, changed: true });
    expect(parsePolicy("straight_through_settler", { minConfidence: "90", valueLimit: "150000" }, current).changed).toBe(false);
    expect(parsePolicy("straight_through_settler", { minConfidence: "30", valueLimit: "1.5" }, current).errors).toEqual({ minConfidence: "Between 50% and 100%.", valueLimit: "Enter a whole number." });
    expect(parsePolicy("budget_guardian", { warnPct: "105", holdPct: "100", maxLineCutShare: "60" }, {}).errors).toEqual({ warnPct: "The warning must come at or before the hold." });
  });
  it("reads a stored run's policy in the console's units", () => {
    expect(policyText("straight_through_settler", run("AR-SET-DN-PG-2291").policyApplied)).toBe("Clears from match confidence: 90% · Value limit per line: AED 150,000 · Evidence gate: on");
    expect(policyText("evidence_chaser", run("AR-EC-PRM-2026-0149").policyApplied)).toBe("Chases from: 5 days · Escalates from: 2 days");
  });
});
