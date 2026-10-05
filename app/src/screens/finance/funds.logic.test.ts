import { beforeAll, describe, expect, it } from "vitest";
import { envelopePosition } from "@/domain/engines";
import type { Actor, World } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { approvalsView, averageFundsDecisionDays, fundsQueue, recentFundsDecisions, suggestedFundsNote } from "./approvals.logic";
import { fundsView, periodText, triggerPlan } from "./funds.logic";
import { approveThrough } from "@/services/approvals.testkit";

const NOW = DEMO_DESIGN_NOW;
const RH = "PRM-2027-0007";
const rania: Actor = { kind: "human", personId: "ps-rania" };

async function submitRamadan(svc: DemoServices): Promise<void> {
  const lines = await svc.promotions.lines(RH);
  const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true, agreedAt: "2026-09-24T00:00:00+04:00" }, rania);
  await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
}

describe("fundsView · Funds control on the seed", () => {
  const w = buildSeedWorld();
  const v = fundsView(w, NOW);
  it("lists the six approved envelopes by brand owner and period, positions from the engine", () => {
    expect(v.groups.map((g) => [g.name, g.rows.map((r) => r.shortName)])).toEqual([
      ["Halden Beverages", ["Halden FY26 H2", "Halden FY27 H1"]],
      ["Orchardline Snacks", ["Orchardline FY26 H2", "Orchardline FY27 H1"]],
      ["Verdalia Personal Care", ["Verdalia FY26 H2", "Verdalia FY27 H1"]]
    ]);
    const hal = v.groups[0].rows[1];
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    if (env === undefined) throw new Error("seed");
    expect(hal.position).toEqual(envelopePosition(env, w, { thresholds: { warnPct: w.policies[0].envelopeWarnPct, holdPct: w.policies[0].envelopeHoldPct } }));
    expect([hal.periodText, hal.pct, hal.pipeline, hal.pctWithPipeline, hal.awaitingApproval, hal.tone, hal.atRisk]).toEqual(["Jan to Jun 2027", "72%", 610_000, "97%", 820_000, "attention", true]);
    expect(hal.promotions.filter((p) => !p.committing).map((p) => p.id)).toEqual([RH]);
  });
  it("totals the stat cards: AED 8.7M of envelope, 54.8% committed, two envelopes at risk with the drafts in progress", () => {
    expect([v.totals.cap, v.totals.committed, v.totals.available, v.totals.envelopes, v.totals.principals]).toEqual([8_700_000, 4_770_000, 3_930_000, 6, 3]);
    expect(Math.round(v.totals.committedShare * 1000) / 10).toBe(54.8);
    expect(v.atRisk.map((r) => [r.shortName, r.pctWithPipeline])).toEqual([["Halden FY27 H1", "97%"], ["Orchardline FY26 H2", "95%"]]);
    expect([v.awaiting.items.map((i) => i.id), v.awaiting.value]).toEqual([["PRM-2026-0170", "PRM-2026-0163"], 480_000]);
  });
  it("raises a Guardian alert per envelope at risk: Ramadan with its stored run, AED 40,000 from PRM-2026-0158-L12 to 95.4%", () => {
    const [hal, orc] = v.alerts;
    expect([hal.trigger?.promotion.id, hal.trigger?.statusLabel, hal.trigger?.pct, hal.trigger?.awaitingFunds]).toEqual([RH, "Draft", "97%", false]);
    expect(hal.guardian?.proposal).toMatchObject({ lineId: "PRM-2026-0158-L12", amount: 40_000, afterPct: "95.4%" });
    expect([hal.guardian?.stored?.run.id, hal.guardian?.stored?.agrees]).toEqual(["AR-BG-PRM-2027-0007", true]);
    expect([orc.trigger?.promotion.id, orc.trigger?.statusLabel, orc.guardian?.stored, orc.guardian?.decision.action]).toEqual(["PRM-2026-0156", "Sent back", null, "warn"]);
  });
  it("says half-year periods in months", () => {
    expect(periodText({ periodStart: "2026-07-01T00:00:00+04:00", periodEnd: "2026-12-31T00:00:00+04:00" })).toBe("Jul to Dec 2026");
    expect(periodText({ periodStart: "2026-07-15T00:00:00+04:00", periodEnd: "2027-01-31T00:00:00+04:00" })).toBe("15 Jul 2026 to 31 Jan 2027");
  });
});

describe("Act 7 at Funds control and Approvals, after Act 6 submits Ramadan", () => {
  const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  let w: World;
  beforeAll(async () => {
    await submitRamadan(svc);
    w = svc.debugWorld();
  });
  it("puts Ramadan first in the funds queue: AED 610,000, 97% of Halden FY27 H1, risk 51 medium", () => {
    const q = fundsQueue(w);
    expect(q.map((i) => i.id)).toEqual([RH, "PRM-2026-0170", "PRM-2026-0163"]);
    expect(q[0]).toMatchObject({ amount: 610_000, envelopeShort: "Halden FY27 H1", envelopePct: "97%", riskScore: 51, riskBand: "medium", riskLabel: "Medium" });
  });
  it("opens the largest by default, with the stat cards and the suggested note built from the facts", () => {
    const v = approvalsView(w, undefined, "ps-arjun", NOW);
    expect([v.selectedId, v.facts?.route.next]).toEqual([RH, "Goes to the General Manager next: above AED 500,000"]);
    expect(v.stats).toMatchObject({ awaiting: 3, value: 1_090_000, highestPct: { pct: "97%", envelope: "Halden FY27 H1" }, avgDays: 3, sentBack: 2 }); // 0156 (sent back) and 0172 (returned by the principal), by stage code (D62)
    if (v.facts === null) throw new Error("facts");
    expect(suggestedFundsNote(v.facts)).toBe(
      "Approved at AED 610,000 with Halden FY27 H1 at 97%. Move AED 40,000 from PRM-2026-0158-L12 as the Budget Guardian proposes, to bring it to 95.4%. Palmgate requests have historically run 18% above what was approved: hold claims to the approved amount."
    );
  });
  it("Halden FY27 H1 now commits the plan: 97% with nothing left in drafts, and the alert links to the funds step", () => {
    const v = fundsView(w, NOW);
    const hal = v.groups[0].rows[1];
    expect([hal.pct, hal.pipeline, hal.position.committed, hal.awaitingApproval]).toEqual(["97%", 0, 2_330_000, 1_430_000]);
    expect([v.alerts[0].trigger?.promotion.id, v.alerts[0].trigger?.awaitingFunds, v.awaiting.value]).toEqual([RH, true, 1_090_000]);
    expect(triggerPlan(w, "env-hal-fy27h1")?.id).toBe(RH);
    expect(v.alerts[0].trigger?.step).toBe("Waiting on your funds step.");
    expect(v.alerts[1].trigger?.step).toBe("Reaches your funds step when Omar Haddad resubmits it.");
  });
  it("records the funds decision with a note and routes it to the authority step; the queue and history follow", async () => {
    await svc.tradeActivities.approve(RH, { byPersonId: "ps-arjun", note: "Approved with the reallocation" });
    const after = svc.debugWorld();
    expect(after.promotions.find((p) => p.id === RH)?.status).toBe("pending_authority");
    expect(fundsQueue(after).map((i) => i.id)).toEqual(["PRM-2026-0170", "PRM-2026-0163"]);
    expect(recentFundsDecisions(after, "ps-arjun")[0]).toMatchObject({ id: RH, decision: "Approved with note", note: "Approved with the reallocation", status: "Awaiting authority" });
    const avg = averageFundsDecisionDays(after, "ps-arjun");
    expect(avg.count).toBe(20);
    const v = approvalsView(after, RH, "ps-arjun", NOW);
    expect([v.selectedId, v.facts?.promotion.status, v.facts?.trail[0].decision]).toEqual([RH, "pending_authority", "Approved with note"]);
    // The Guardian's alert stays on Ramadan while it waits on the General Manager; once approved, no plan is left to check.
    expect([fundsView(after, NOW).alerts[0].trigger?.promotion.id, fundsView(after, NOW).alerts[0].trigger?.step]).toEqual([RH, "Funds approved; with Tariq Al Mansoori at the authority step."]);
    await approveThrough(svc, RH);
    const approved = fundsView(svc.debugWorld(), NOW).alerts[0];
    expect([approved.envelope.shortName, approved.trigger, approved.guardian]).toEqual(["Halden FY27 H1", null, null]);
  });
});
