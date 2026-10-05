// Story invariants: the numbers STORYLINE.md promises, asserted on the assembled seed world.
import { describe, expect, it } from "vitest";
import { AGENT_KEYS, COMMITTING_STATUSES } from "@/domain/types";
import { buildSeedWorld } from "./world";

const w = buildSeedWorld();
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const promo = (id: string) => w.promotions.find((p) => p.id === id);
const spendBy = (promotionId: string, mechanicId: string) => sum(w.promotionLines.filter((l) => l.promotionId === promotionId && l.mechanicId === mechanicId).map((l) => l.plannedSpend));
const OVERNIGHT = [Date.parse("2026-09-23T18:00:00+04:00"), Date.parse("2026-09-24T09:00:00+04:00")];
const overnight = (iso: string) => Date.parse(iso) >= OVERNIGHT[0] && Date.parse(iso) < OVERNIGHT[1];

describe("story invariants", () => {
  it("Thread 1: Summer Chill, Halden × Palmgate, 1 Jul – 31 Aug, 14 stores, AED 420,000", () => {
    expect(promo("PRM-2026-0142")).toMatchObject({ name: "Summer Chill", principalId: "pr-halden", partnerId: "rp-palmgate", plannedSpend: 420_000, stage: "claim" });
    expect(promo("PRM-2026-0142")?.storeIds).toHaveLength(14);
    expect([spendBy("PRM-2026-0142", "mech-price-off"), spendBy("PRM-2026-0142", "mech-display")]).toEqual([252_000, 168_000]);
  });
  it("Act 2: DN-PG-2291 = 468,200; 277,400 settled straight through; 36,000 gated; 22,800 duplicate", () => {
    const lines = w.claimLines.filter((l) => l.claimId === "DN-PG-2291");
    expect(sum(lines.map((l) => l.claimedAmount))).toBe(468_200);
    expect(sum(w.settlements.filter((s) => s.claimId === "DN-PG-2291").map((s) => s.amount))).toBe(277_400);
    const proven = new Set(w.evidence.filter((e) => e.promotionId === "PRM-2026-0142" && e.verdicts.every((v) => v.state === "pass")).map((e) => e.storeId));
    const display = lines.find((l) => l.mechanicId === "mech-display");
    expect((display?.storeIds.filter((s) => !proven.has(s)).length ?? 0) * 12_000).toBe(36_000);
    expect(w.matchResults.find((m) => m.duplicateOfLineId === "DN-PG-2244-L1")?.claimLineId).toBe("DN-PG-2291-L5");
    expect(lines.find((l) => l.id === "DN-PG-2291-L5")?.claimedAmount).toBe(22_800);
  });
  it("Act 1: overnight, Claim Intake read 6 deductions; the Settler cleared 9 lines for posting (AED 486K); 2 went to the exception queue", () => {
    const runs = w.agentRuns.filter((r) => overnight(r.at));
    expect(runs.filter((r) => r.agent === "claim_intake")).toHaveLength(6);
    const settler = runs.filter((r) => r.agent === "straight_through_settler");
    expect(sum(settler.map((r) => r.recordsTouched.filter((t) => t.kind === "claimLine").length))).toBe(9);
    // D55: the Settler's line decisions of record (Decided_By = the agent), cleared for posting, not settled.
    const cleared = w.claimLines.filter((l) => l.match?.decidedBy?.kind === "agent" && overnight(l.match.decidedAt ?? ""));
    expect([cleared.length, sum(cleared.map((l) => l.acceptedAmount))]).toEqual([9, 486_000]);
    expect(runs.filter((r) => r.agent === "exception_worker" && r.outcome === "escalated")).toHaveLength(2);
  });
  it("Thread 2: Ramadan Hydration 2027 is the Next-Cycle Planner's draft, ~610,000, taking Halden FY27 H1 to 97%", () => {
    const rh = promo("PRM-2027-0007");
    expect(rh).toMatchObject({ status: "draft", origin: "agent", plannedSpend: 610_000, sourceRecommendationId: "NCR-2026-0142" });
    const rec = w.nextCycleRecommendations.find((r) => r.id === "NCR-2026-0142");
    for (const m of rec?.proposedMix ?? []) expect(spendBy("PRM-2027-0007", m.mechanicId)).toBe(m.plannedSpend);
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    const committed = sum(w.promotions.filter((p) => p.envelopeId === env?.id && COMMITTING_STATUSES.includes(p.status)).map((p) => p.plannedSpend));
    expect([env?.cap, committed, committed + (rh?.plannedSpend ?? 0)]).toEqual([2_400_000, 1_720_000, 2_330_000]);
    expect(Math.round(((committed + 610_000) / 2_400_000) * 100)).toBe(97);
  });
  it("Act 6: the Budget Guardian's stored 40K proposal follows its policy: at most 60% of the 64,000 flyer line, in AED 10,000 steps", () => {
    const policy = w.agentPolicies.find((p) => p.agent === "budget_guardian");
    expect(policy?.values).toEqual({ warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 });
    const run = w.agentRuns.find((r) => r.id === "AR-BG-PRM-2027-0007");
    expect(run?.policyApplied).toEqual(policy?.values);
    expect(run?.actions).toContain("Proposed moving AED 40,000 from PRM-2026-0158-L12");
    const flyer = w.promotionLines.find((l) => l.id === "PRM-2026-0158-L12");
    expect(Math.round(((flyer?.plannedSpend ?? 0) * (policy?.values.maxLineCutShare ?? Number.NaN)) / 10_000) * 10_000).toBe(40_000);
  });
  it("Act 7: Palmgate requests have historically run 18% above what was approved", () => {
    const decided = w.promotions.filter((p) => p.partnerId === "rp-palmgate" && (p.status === "approved" || p.status === "closed"));
    expect(sum(decided.map((p) => p.requestedSpend ?? 0)) / sum(decided.map((p) => p.plannedSpend))).toBeCloseTo(1.18, 6);
  });
  it("puts all eight agents on stage with about thirty runs", () => {
    expect(w.agentRuns.length).toBeGreaterThanOrEqual(30);
    expect(new Set(w.agentRuns.map((r) => r.agent))).toEqual(new Set(AGENT_KEYS));
  });
  it("stores AI outputs as ready texts with no absolute dates", () => {
    for (const o of w.aiOutputs) {
      expect(o.state).toBe("ready");
      expect(o.text).not.toMatch(/\b20\d\d\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/);
    }
  });
  it("keeps the activity log append-only in time order", () => {
    const times = w.activity.map((a) => a.at);
    expect([...times].sort()).toEqual(times);
    expect(w.activity.length).toBeGreaterThan(100);
  });
});
