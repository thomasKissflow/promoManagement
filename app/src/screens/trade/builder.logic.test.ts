import { describe, expect, it } from "vitest";
import { authorityForPromotion, envelopeWithPlan, forecastPromotion, predictActivityBounce } from "@/domain/engines";
import type { World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { memoryStore } from "@/lib/storage";
import { createDemoServices } from "@/services/demo";
import { amountInText, authorityReason, bannerOf, belowPct, BUILDER_STEPS, builderView, draftsInProgress, latestAgentDraftId, lineNo, listText, neighbours, stepFrom, type BuilderView } from "./builder.logic";

const NOW = DEMO_DESIGN_NOW;
const RH = "PRM-2027-0007";

function view(w: World = buildSeedWorld(), id = RH, asOf = NOW): BuilderView {
  const v = builderView(w, id, asOf);
  if (v === null) throw new Error(`no builder view for ${id}`);
  return v;
}

describe("builder navigation", () => {
  it("has the six steps in order and reads the step from the URL", () => {
    expect(BUILDER_STEPS.map((s) => s.label)).toEqual(["Activity", "Scope", "Mechanics & lines", "Forecast & P&L", "Budget check", "Review & submit"]);
    expect([stepFrom("budget"), stepFrom(null), stepFrom("nope")]).toEqual(["budget", "proposal", "proposal"]);
    expect([neighbours("proposal").prev, neighbours("proposal").next?.key, neighbours("review").next]).toEqual([null, "scope", null]);
  });
  it("opens New promotion on the newest agent draft; with none waiting, lists the drafts in progress", () => {
    const w = buildSeedWorld();
    expect(latestAgentDraftId(w)).toBe(RH);
    expect(draftsInProgress(w).map((d) => [d.id, d.agent])).toEqual([[RH, true], ["PRM-2026-0174", false], ["PRM-2026-0172", false], ["PRM-2026-0156", false]]);
    const rh = w.promotions.find((p) => p.id === RH);
    if (rh === undefined) throw new Error("seed");
    if (rh.tradeActivity === undefined) throw new Error("not an activity");
    rh.tradeActivity.stageCode = "ACT.FUNDS";
    expect(latestAgentDraftId(w)).toBeNull();
    // 0172 is back with the initiator after the principal's return (ACT.PRINCIPAL_RET): sent back, by stage code (D62).
    expect(draftsInProgress(w).map((d) => [d.id, d.status])).toEqual([["PRM-2026-0174", "Draft"], ["PRM-2026-0172", "Sent back"], ["PRM-2026-0156", "Sent back"]]);
  });
  it("orders lines by their number, not as text", () => {
    expect(["PRM-2027-0007-L10", "PRM-2027-0007-L2"].sort((a, b) => lineNo(a) - lineNo(b))).toEqual(["PRM-2027-0007-L2", "PRM-2027-0007-L10"]);
  });
});

describe("builderView · Act 6, Ramadan Hydration 2027", () => {
  const w = buildSeedWorld();
  const v = view(w);

  it("is the Next-Cycle Planner's editable draft, learned from Summer Chill, with its stored run", () => {
    expect([v.editable, v.statusLabel, v.partnerName, v.envelopeName]).toEqual([true, "Draft", "Palmgate Hypermarkets", "Halden FY27 H1 Support"]);
    expect(v.origin?.sourceName).toBe("Summer Chill");
    expect([v.origin?.run?.id, v.origin?.run?.confidence]).toEqual(["AR-NCP-PRM-2026-0142", 0.81]);
    expect(v.origin?.rationale?.id).toBe("AI-NCR-NCR-2026-0142");
    expect(v.proposal.parties.map((x) => [x.org, x.person])).toEqual([["Crescent Bay Distribution", "Rania Aziz"], ["Halden Beverages", "Daniel Brooks"], ["Palmgate Hypermarkets", "Faisal Qureshi"]]);
  });

  it("shows the mix with each line's reason: more display, a smaller price-off, an iftar-bundle free-goods line, ≈ AED 610,000", () => {
    expect(v.lines.groups.map((g) => [g.name, g.spend, g.planned, g.change])).toEqual([
      ["Display", 252_000, 252_000, "more"],
      ["Price-off", 198_000, 198_000, "less"],
      ["Free goods", 160_000, 160_000, "new"]
    ]);
    expect(v.lines.groups.map((g) => g.reason)).toEqual(["Display support outperformed price-off at hypermarkets", "A lighter price-off protects margin", "An iftar bundle targets the evening basket"]);
    expect([v.lines.total, v.lines.plannerTotal, v.lines.rows.length]).toEqual([610_000, 610_000, 18]);
    expect(v.lines.groups.map((g) => g.lastCycle)).toEqual([168_000, 252_000, 0]);
    expect(v.lines.rows.filter((r) => r.needsTarget).map((r) => [r.id, r.item])).toEqual([["PRM-2027-0007-L13", "Al Ain"], ["PRM-2027-0007-L14", "Ras Al Khaimah"]]);
    expect(v.lines.rows.find((r) => r.id === "PRM-2027-0007-L18")).toMatchObject({ item: "Mango 1L", rateLocked: true, unitRate: 40 });
    expect(v.lines.rows.filter((r) => r.depth !== null).map((r) => Math.round((r.depth ?? 0) * 1000) / 10)).toEqual([10.7, 10, 9.4]);
  });

  it("scopes 14 Palmgate stores in 5 cities and 4 SKUs over the Ramadan window", () => {
    expect([v.scope.storeCount, v.scope.cities.map((c) => c.city), v.scope.tierLabel]).toEqual([14, ["Dubai", "Sharjah", "Abu Dhabi", "Al Ain", "Ras Al Khaimah"], "Strategic account"]);
    expect(v.scope.skus.map((s) => s.name)).toEqual(["Orange 1.5L", "Lemon Mint 1.5L", "Apple 1.5L", "Mango 1L"]);
    expect(v.scope.cities.flatMap((c) => c.stores).filter((s) => s.needsTarget).map((s) => s.name)).toEqual(["Al Ain", "Ras Al Khaimah"]);
    expect([v.scope.days, v.proposal.windowName]).toEqual([30, "Ramadan 2027 (approx.)"]);
  });

  it("forecasts from the engine: baseline 22,191 cases from the same weeks last year, incremental 8,059–12,526 (point 10,293), ROI −72.41%", () => {
    const f = forecastPromotion(w, RH, { asOf: NOW });
    expect(v.forecast.f).toEqual(f);
    expect(v.forecast.figures).toMatchObject({ baseline: "22,191", incLow: "8,059", incPoint: "10,293", incHigh: "12,526", roi: "−72.41%", roiLow: "−78.39%", roiHigh: "−66.42%", upliftPoint: "+46.38%" });
    expect(v.forecast.baselineText).toBe("the same 5 weeks last year");
    expect(v.forecast.drivers.map((d) => [d.label, d.value, d.demo])).toEqual([["Season", "+14.69%", false], ["Last cycle", "+46.38%", false], ["Weather", "×1.00", true]]);
    expect(v.forecast.drivers[1].note).toBe("Incremental cases per AED 1,000 learned from reviews: Display 21.35 and Price-off 15.97 from Summer Chill; Free goods 10.94 from Souqline Summer Bulk");
    expect(v.forecast.mechanics.map((m) => [m.name, m.sourceLabel, m.rangePct, m.noEvidence])).toEqual([["Display", "Same brand owner and retailer", 0.2, false], ["Price-off", "Same brand owner and retailer", 0.2, false], ["Free goods", "Same brand owner", 0.3, false]]);
    expect(v.forecast.lastCycle?.name).toBe("Summer Chill");
    expect(v.forecast.chartMax).toBe(40_000);
  });

  it("labels a mechanic with no review on record as no evidence", () => {
    const early = view(buildSeedWorld(), RH, "2026-07-01T09:00:00+04:00");
    expect(early.forecast.mechanics.map((m) => [m.sourceLabel, m.noEvidence, m.low, m.high])).toEqual([["No evidence", true, 0, 0], ["No evidence", true, 0, 0], ["No evidence", true, 0, 0]]);
    expect(early.forecast.drivers[1].note).toBe("Incremental cases per AED 1,000 learned from reviews: no evidence for Display, Price-off and Free goods");
  });

  it("takes Halden FY27 H1 from 1,720,000 to 2,330,000 of 2,400,000 (97%); the Guardian proposes AED 40,000 from PRM-2026-0158-L12, 95.4%, below 96%", () => {
    const env = envelopeWithPlan(v.promotion, w.supportEnvelopes, w);
    expect([v.budget.before, v.budget.after, v.budget.position.cap, v.budget.pct, v.budget.tone, v.budget.committedByPlan]).toEqual([1_720_000, 2_330_000, 2_400_000, "97%", "attention", false]);
    expect(v.budget.position).toEqual(env);
    expect([v.budget.guardian.action, v.budget.guardian.escalatedTo]).toEqual(["warn", "finance"]);
    expect(v.budget.proposal).toMatchObject({ lineId: "PRM-2026-0158-L12", amount: 40_000, afterPct: "95.4%", below: "below 96%", committedAfter: 2_290_000, lineNote: "New Year flyer, front page", partnerName: "Dunefresh Supermarkets", unproven: true });
    expect(v.budget.stored).toMatchObject({ lineId: "PRM-2026-0158-L12", amount: 40_000, agrees: true });
    expect(v.budget.stored?.run.id).toBe("AR-BG-PRM-2027-0007");
    expect(v.budget.note?.id).toBe("AI-RLN-PRM-2027-0007");
    expect(v.budget.others.reduce((a, o) => a + o.spend, 0)).toBe(1_720_000);
  });

  it("flags Al Ain and Ras Al Khaimah without targets and L1's crisps brand as blocking, Palmgate's slots as advisory (no pre-plan agreement for Halden)", () => {
    expect(v.review.bounce).toEqual(predictActivityBounce(w, RH, { routing: { levels: v.review.activity?.route.levels ?? [] } }));
    expect(v.review.checks.filter((c) => c.state !== "pass").map((c) => [c.label, c.state])).toEqual([
      ["Palmgate Al Ain has no sell-out target", "blocking"],
      ["Palmgate Ras Al Khaimah has no sell-out target", "blocking"],
      ["Palmgate's slots not committed", "advisory"],
      ["Line L1: Orchardline Crisps is not a brand of this activity's principal.", "blocking"]
    ]);
    expect(v.review.checks.find((c) => c.key === "agreement")).toMatchObject({ label: "No pre-plan agreement needed", state: "pass" });
    expect(v.review.checks.filter((c) => ["references", "cofunding", "routing"].includes(c.key)).map((c) => c.label)).toEqual([
      "Principal reference and supporting document set", "Co-funding 60% by Halden Beverages", "Routing resolved: 4 levels named, segregation of duties clean"
    ]);
    expect([v.review.blocking, v.review.advisory, v.review.canSubmit, v.review.submitted]).toEqual([3, 1, false, false]);
    expect(v.review.targets.map((t) => [t.storeName, t.lineIds, t.suggestion])).toEqual([
      ["Palmgate Al Ain", ["PRM-2027-0007-L13"], { qty: 600, fromName: "Summer Chill" }],
      ["Palmgate Ras Al Khaimah", ["PRM-2027-0007-L14"], { qty: 600, fromName: "Summer Chill" }]
    ]);
    expect(v.steps.map((s) => [s.summary, s.attention])).toEqual([
      ["Seasonal festival · co-funding 60%", false], ["14 stores · 4 SKUs", false], ["3 mechanics · 18 lines", false], ["Baseline 22,191 cases", false], ["Guardian warns", true], ["3 to fix", true]
    ]);
  });

  it("previews who will approve, by name and why, under Governed: funds review, four levels, then Halden", () => {
    const r = v.review.activity?.route;
    expect(r?.source).toBe("preview");
    expect(r?.steps.map((x) => [x.label, x.who, x.role, x.state])).toEqual([
      ["Submit", "Rania Aziz", "Initiator", "current"],
      ["Funds review", "Arjun Menon", "Commercial Finance", "next"],
      ["Level 1", "Farah Mansour", "Key Account Lead", "next"],
      ["Level 2", "Khalid Nasser", "Sales Manager", "next"],
      ["Level 3", "Nadia Khoury", "Sales Unit Head", "next"],
      ["Level 4", "Tariq Al Mansoori", "Commercial Director", "next"],
      ["Principal approval", "Daniel Brooks", "Halden Beverages", "next"],
      ["Approved", "Agreement issued", "Customer accepts on the portal", "next"]
    ]);
    expect(v.review.activity?.acting).toMatchObject({ personId: "ps-rania", self: true });
    expect(v.activity?.facts.find((f) => f.label === "Planned incl. tax")).toEqual({ label: "Planned incl. tax", value: "AED 640,500", note: "AED 610,000 + AED 30,500 tax, per line" });
    expect([v.activity?.typeId, v.activity?.cofundingPct, v.activity?.accountLevel, v.activity?.editable, v.activity?.prePlan]).toEqual(["at-seasonal", 60, "chain", true, false]);
  });

  it("clears the blocking flags once the targets are in and L1 is re-tagged, and after submission reads the routing of record with funds review current", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const lines = (await svc.promotions.lines(RH)).map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
    await svc.promotions.updateDraft(RH, { lines }, { kind: "human", personId: "ps-rania" });
    const ready = view(svc.debugWorld());
    expect([ready.review.blocking, ready.review.advisory, ready.review.canSubmit]).toEqual([0, 1, true]);
    expect(ready.steps[5].summary).toBe("Ready to submit");
    await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
    const sent = view(svc.debugWorld());
    expect([sent.editable, sent.review.submitted, sent.review.canSubmit, sent.statusLabel]).toEqual([false, true, false, "Awaiting funds"]);
    expect(sent.review.activity?.route.source).toBe("record");
    expect(sent.review.activity?.route.steps.map((r) => r.state)).toEqual(["done", "current", "next", "next", "next", "next", "next", "next"]);
    expect([sent.budget.committedByPlan, sent.budget.before, sent.budget.after, sent.budget.pct]).toEqual([true, 1_720_000, 2_330_000, "97%"]);
  });

  it("builds a view for any draft, e.g. a manual one with no planner behind it", () => {
    const other = view(w, "PRM-2026-0174");
    expect([other.origin, other.lines.plannerTotal, other.lines.groups.every((g) => g.change === null)]).toEqual([null, null, true]);
    expect(other.forecast.mechanics.map((m) => m.sourceLabel)).toEqual(["Same brand owner", "Whole portfolio", "Same brand owner"]);
    expect(builderView(w, "PRM-NOPE", NOW)).toBeNull();
  });
});

describe("authority reasons", () => {
  const w = buildSeedWorld();
  const reason = (id: string, spend?: number) => {
    const p = { ...(w.promotions.find((x) => x.id === id) as World["promotions"][number]) };
    if (spend !== undefined) p.plannedSpend = spend;
    return authorityReason(w, p, authorityForPromotion(p, w));
  };
  it("names the band, the account tier or the mechanic that decided the level", () => {
    expect(reason(RH)).toBe("AED 610,000 is above AED 500,000, so the General Manager decides");
    expect(reason(RH, 300_000)).toBe("AED 300,000 is between AED 150,000 and AED 500,000 at a strategic account, so the General Manager decides");
    expect(reason("PRM-2026-0174", 100_000)).toBe("Loyalty in the plan needs at least the Head of Sales");
  });
});

describe("builder helpers", () => {
  it("reads the amount a stored agent action names and the whole percent a share stays below", () => {
    expect([amountInText("Proposed moving AED 40,000 from PRM-2026-0158-L12"), amountInText("Warned: envelope at 97% with this draft")]).toEqual([40_000, null]);
    expect([belowPct(0.9542), belowPct(0.95), belowPct(0.969)]).toEqual(["below 96%", "below 96%", "below 97%"]);
    expect([listText(["Display"]), listText(["Display", "Price-off"]), listText(["Display", "Price-off", "Free goods"]), listText([])]).toEqual(["Display", "Display and Price-off", "Display, Price-off and Free goods", ""]);
    expect([bannerOf("Palmgate Hypermarkets"), bannerOf("Souqline Cash & Carry")]).toEqual(["Palmgate", "Souqline"]);
  });
});
