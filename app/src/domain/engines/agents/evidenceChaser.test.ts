import { describe, expect, it } from "vitest";
import type { AgentPolicy, Promotion, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { evidenceChaser } from "./evidenceChaser";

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
});
