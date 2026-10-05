import { describe, expect, it } from "vitest";
import { envelopeWithPlan, executionStatus, predictBounce } from "@/domain/engines";
import type { ActivityStageCode, Promotion, World } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { inMarketNow, workspaceView } from "./workspace.logic";

const NOW = DEMO_DESIGN_NOW;

/** A copy of the activity at another stage code (the legacy pair is not read, D62). */
const atStage = (p: Promotion, code: ActivityStageCode): Promotion => {
  const c = structuredClone(p);
  if (c.tradeActivity !== undefined) c.tradeActivity.stageCode = code;
  return c;
};

describe("workspaceView · needs you", () => {
  const w = buildSeedWorld();
  const v = workspaceView(w, NOW);

  it("puts the Next-Cycle Planner's draft first: Ramadan Hydration 2027, with its stored run and reasons", () => {
    expect(v.draft?.promotion.id).toBe("PRM-2027-0007");
    expect([v.draft?.sourceName, v.draft?.brandName, v.draft?.partnerName]).toEqual(["Summer Chill", "Halden Chill", "Palmgate Hypermarkets"]);
    expect(v.draft?.run).toMatchObject({ id: "AR-NCP-PRM-2026-0142", agent: "next_cycle_planner", confidence: 0.81 });
    expect(v.draft?.mix.map((m) => [m.name, m.plannedSpend, m.reason])).toEqual([
      ["Display", 252_000, "Display support outperformed price-off at hypermarkets"],
      ["Price-off", 198_000, "A lighter price-off protects margin"],
      ["Free goods", 160_000, "An iftar bundle targets the evening basket"]
    ]);
    expect(v.draft?.rationale?.id).toBe("AI-NCR-NCR-2026-0142");
  });
  it("checks the draft live with the engines: the envelope at 97% with it, and the 2 stores the bounce predictor flags", () => {
    const rh = w.promotions.find((p) => p.id === "PRM-2027-0007");
    if (rh === undefined) throw new Error("PRM-2027-0007 missing");
    expect(v.draft?.envelope).toEqual(envelopeWithPlan(rh, w.supportEnvelopes, w));
    expect(Math.round((v.draft?.envelope.utilisationWithPreview ?? 0) * 100)).toBe(97);
    expect(v.draft?.storesWithoutTargets).toEqual(["Palmgate Al Ain", "Palmgate Ras Al Khaimah"]);
    expect(predictBounce(w, rh.id).storesWithoutTargets).toHaveLength(2);
    // Halden approves after the internal levels (no pre-plan agreement); the activity check flags L1's crisps brand.
    expect(v.draft?.blocking).toEqual(["Orchardline Crisps is not a brand of this activity's principal."]);
  });
  it("lists the send-back with the funds step's note, and the brand owner's claim-pack dispute routed to the account's KAM", () => {
    expect(v.sentBack.map((s) => [s.promotion.id, s.byName, s.ownerName, s.note])).toEqual([["PRM-2026-0156", "Arjun Menon", "Omar Haddad", "Display fee is above the Dunefresh rate card. Resubmit at AED 190,000 or below."]]);
    expect(v.disputes.map((d) => [d.dispute.id, d.principalName, d.packId, d.promotionName, d.kamName, d.status, d.reason, d.dispute.amount])).toEqual([["DSP-2026-029", "Verdalia Personal Care", "CP-2026-013", "Summer Body Care", "Omar Haddad", "Responded", "Missing evidence", 25_000]]);
    expect(v.disputes[0].sla.label).toBe("Due in 2 days");
  });
  it("adds the reviews still in draft, Summer Chill first, Spring Water Multipack's terms drafted but not sent, and the principal's return: seven items", () => {
    expect(v.reviews.map((r) => r.promotionId)).toEqual(["PRM-2026-0142", "PRM-2026-0137"]);
    expect(v.termsToSend.map((t) => [t.promotion.id, t.next, t.since])).toEqual([["PRM-2026-0161", "send", "2026-09-09T11:00:00+04:00"]]);
    expect(v.principalReturns.map((r) => [r.promotion.id, r.byName, r.principalName])).toEqual([["PRM-2026-0172", "Claire Whitfield", "Orchardline Snacks"]]);
    expect(v.needsCount).toBe(7);
  });
  it("drops the draft from Needs you once it has been submitted", () => {
    const next: World = structuredClone(w);
    const rh = next.promotions.find((p) => p.id === "PRM-2027-0007");
    if (rh === undefined) throw new Error("PRM-2027-0007 missing");
    if (rh.tradeActivity === undefined) throw new Error("not an activity");
    rh.tradeActivity.stageCode = "ACT.FUNDS";
    expect(workspaceView(next, NOW).draft).toBeNull();
  });
});

describe("workspaceView · pipeline, in market and windows", () => {
  const w = buildSeedWorld();
  const v = workspaceView(w, NOW);

  it("counts the pipeline by PG Stage Map spine stage (D62) with the cancelled activity left out", () => {
    expect(v.stages.map((s) => [s.key, s.count])).toEqual([
      ["request", 4], ["approval", 4], ["principal", 0], ["approved", 4], ["execution", 6], ["finance", 1], ["posting", 0], ["principal_acceptance", 0], ["review", 1], ["completed", 3]
    ]);
    expect(v.pipeline.map((r) => r.promotion.id)).not.toContain("PRM-2026-0168");
    expect(v.pipeline).toHaveLength(23);
    expect(v.pipeline.find((r) => r.promotion.id === "PRM-2026-0142")).toMatchObject({ stage: "execution", stageLabel: "Execution" });
    expect(v.stages.find((s) => s.key === "approval")?.spend).toBe(1_180_000);
    expect(v.stats).toMatchObject({ openCount: 20, awaitingCount: 4, awaitingSpend: 1_180_000 });
  });
  it("shows live execution for the promotions in market, with the evidence gate over their display spend", () => {
    expect(v.inMarket.map((m) => m.promotion.id)).toEqual(["PRM-2026-0149", "PRM-2026-0151", "PRM-2026-0150"]);
    const hair = v.inMarket[0];
    expect(hair.status).toEqual(executionStatus(hair.promotion, w.evidence, w.storeVisits));
    expect(hair.status.text).toBe("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(hair.issues).toEqual([{ storeName: "Palmgate Deira", what: "Price tag wrong" }, { storeName: "Palmgate Mirdif", what: "Not yet visited" }]);
    expect([hair.gate?.spend, hair.gate?.meetsThreshold, hair.gate?.heldAmount, hair.daysLeft, hair.chaser?.id]).toEqual([140_000, false, 20_000, 6, "AR-EC-PRM-2026-0149"]);
    // A volume rebate is proven by the ERP invoice: no shelf gate, no store issues.
    const rebate = v.inMarket[2];
    expect([rebate.gate, rebate.issues, rebate.otherProof]).toEqual([null, [], ["ERP invoice"]]);
    expect([v.stats.inMarketVerified, v.stats.inMarketStores]).toEqual([15, 19]);
  });
  it("uses the window rule for in market: approved and today inside the window, its last day included", () => {
    const hair = w.promotions.find((p) => p.id === "PRM-2026-0149");
    if (hair === undefined) throw new Error("PRM-2026-0149 missing");
    expect([inMarketNow(hair, "2026-09-29T23:59:00+04:00"), inMarketNow(hair, "2026-09-30T00:00:00+04:00"), inMarketNow(atStage(hair, "ACT.REQ"), NOW), inMarketNow(atStage(hair, "ACT.DONE"), NOW)]).toEqual([true, false, false, false]);
  });
  it("looks ahead to the next seasonal windows with the promotions planned in each", () => {
    expect(v.windows.map((x) => [x.window.name, x.daysUntil, x.promotions.length])).toEqual([
      ["UAE National Day 2026", 69, 1], ["Winter shopping festival 2026", 82, 2], ["Ramadan 2027 (approx.)", 137, 4], ["Eid al-Fitr 2027 (approx.)", 167, 0]
    ]);
    expect(v.windows[2].plannedSpend).toBe(1_500_000);
  });
  it("lists overnight agent runs that report to Trade Marketing, newest first", () => {
    expect(v.agentRuns.map((r) => r.id)).toEqual(["AR-DS-PRM-2026-0153", "AR-EC-PRM-2026-0151", "AR-EC-PRM-2026-0149", "AR-NCP-PRM-2026-0142"]);
  });
  it("Act 8: once Ramadan is approved its terms wait to be generated, then sent; sending takes them out of Needs you", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const rania = { kind: "human" as const, personId: "ps-rania" };
    const RH = "PRM-2027-0007";
    const lines = await svc.promotions.lines(RH);
    await svc.promotions.updateDraft(RH, { lines: lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty })), agreeProposal: true }, rania);
    await svc.promotions.submit(RH, rania);
    await svc.promotions.approveFunds(RH, { byPersonId: "ps-arjun", note: "With the reallocation", next: "authority" });
    await svc.promotions.approveAuthority(RH, { byPersonId: "ps-tariq" });
    expect(workspaceView(svc.debugWorld(), NOW).termsToSend.map((t) => [t.promotion.id, t.next])).toEqual([[RH, "generate"], ["PRM-2026-0161", "send"]]);
    await svc.execution.generateTerms(RH, rania);
    expect(workspaceView(svc.debugWorld(), NOW).termsToSend[0]).toMatchObject({ promotion: { id: RH }, next: "send" });
    await svc.execution.sendTerms("TT-2027-0007", rania);
    expect(workspaceView(svc.debugWorld(), NOW).termsToSend.map((t) => t.promotion.id)).toEqual(["PRM-2026-0161"]);
  });
  it("moves with a services write: submitting the send-back takes it out of Needs you", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const before = workspaceView(svc.debugWorld(), NOW);
    expect(before.sentBack).toHaveLength(1);
    await svc.promotions.submit("PRM-2026-0156", { kind: "human", personId: "ps-omar" });
    expect(workspaceView(svc.debugWorld(), NOW).sentBack).toHaveLength(0);
  });
});
