import { beforeAll, describe, expect, it } from "vitest";
import { fundsRiskForPromotion } from "@/domain/engines";
import type { Actor } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { approvalFacts, briefForecast, envelopeShortName, meanDays, routeView, waitingSince, type ApprovalFacts } from "./approval.logic";
import { decisionChoices, decisionReady, decisionWrite, noteRequired } from "./decision.logic";

const NOW = DEMO_DESIGN_NOW;
const RH = "PRM-2027-0007";
const rania: Actor = { kind: "human", personId: "ps-rania" };

/** Act 6 through the services: the two targets, the agreement, then submit (the builder's "Save fixes" and "Submit"). */
async function submitRamadan(svc: DemoServices): Promise<void> {
  const lines = await svc.promotions.lines(RH);
  const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true, agreedAt: "2026-09-24T00:00:00+04:00" }, rania);
  await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
}

function facts(w: Parameters<typeof approvalFacts>[0], id = RH): ApprovalFacts {
  const f = approvalFacts(w, id, NOW);
  if (f === null) throw new Error(`no facts for ${id}`);
  return f;
}

describe("approvalFacts · Act 7, Ramadan Hydration 2027 at the funds step", () => {
  const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  let f: ApprovalFacts;
  beforeAll(async () => {
    await submitRamadan(svc);
    f = facts(svc.debugWorld());
  });

  it("reads AED 610,000, 97% of Halden FY27 H1, committed now that it is submitted", () => {
    expect([f.promotion.status, f.promotion.plannedSpend, f.statusLabel]).toEqual(["pending_funds", 610_000, "Awaiting funds"]);
    expect([f.envelope.shortName, f.envelope.pct, f.envelope.before, f.envelope.after, f.envelope.cap, f.envelope.committedByPlan, f.envelope.tone]).toEqual(["Halden FY27 H1", "97%", 1_720_000, 2_330_000, 2_400_000, true, "attention"]);
    expect(f.envelope.availableAfter).toBe(70_000);
  });
  it("scores funds risk 51/100, medium, from its three parts, with Palmgate's 18%", () => {
    expect([f.risk.score, f.risk.band, f.risk.bandLabel]).toEqual([51, "medium", "Medium"]);
    expect(f.risk.sentence).toBe("Palmgate requests have historically run 18% above what was approved");
    expect(f.risk.parts.map((p) => [p.key, p.points, p.max])).toEqual([["inflation", 14.4, 40], ["headroom", 34.2, 40], ["disputes", 2.4, 20]]);
    expect(Math.round(f.risk.parts.reduce((a, p) => a + p.points, 0))).toBe(51);
    expect(f.risk.parts[0].fact).toBe("Palmgate requests ran 18% above approved");
    expect([f.risk.history.requested, f.risk.history.approved, f.risk.history.promotions.length]).toEqual([2_513_400, 2_130_000, 7]);
    expect(f.risk.score).toBe(fundsRiskForPromotion(svc.debugWorld(), RH).score);
  });
  it("routes to the General Manager next: above AED 500,000", () => {
    expect([f.authority.next, f.authority.requiredLevel]).toEqual(["authority", 2]);
    expect(f.route).toMatchObject({ why: "Above AED 500K", next: "Goes to the General Manager next: above AED 500,000", reason: "AED 610,000 is above AED 500,000, so the General Manager decides", approverName: "Tariq Al Mansoori", approverTitle: "General Manager" });
  });
  it("gives the rules verdict Approve with note, with the envelope, the 18% and the advisory flag as reasons", () => {
    expect(f.verdict.label).toBe("Approve with note");
    expect(f.verdict.holds).toEqual([]);
    expect(f.verdict.notes).toEqual(["This plan takes the envelope to 97% of its cap.", "Palmgate requests have historically run 18% above what was approved.", "1 advisory flag from the bounce check."]);
    expect(f.bounce).toEqual({ blocking: [], advisory: ["Palmgate's slots not committed"] });
  });
  it("shows the Guardian's live proposal next to its stored run, which still agrees", () => {
    expect(f.guardian.decision.action).toBe("warn");
    expect(f.guardian.proposal).toMatchObject({ lineId: "PRM-2026-0158-L12", amount: 40_000, afterPct: "95.4%", below: "below 96%", committedAfter: 2_290_000, partnerName: "Dunefresh Supermarkets", unproven: true });
    expect([f.guardian.stored?.run.id, f.guardian.stored?.agrees, f.guardian.note?.id]).toEqual(["AR-BG-PRM-2027-0007", true, "AI-RLN-PRM-2027-0007"]);
  });
  it("waits from submission; the trail is empty until someone decides", () => {
    expect(f.waitingSince).toBe(NOW);
    expect(f.trail).toEqual([]);
  });
  it("forecasts the brief's range from the engine: 8,059–12,526 over 22,191, ROI −72.41%", () => {
    expect(briefForecast(svc.debugWorld(), RH, NOW)).toEqual({ baseline: 22_191, incLow: 8_059, incPoint: 10_293, incHigh: 12_526, roi: -0.7241 });
  });
});

describe("approvalFacts on the seed", () => {
  const w = buildSeedWorld();
  it("still in draft, Ramadan would be held by the rules: 3 issues would get it sent back", () => {
    const f = facts(w);
    expect([f.verdict.label, f.bounce.blocking.length, f.envelope.committedByPlan, f.envelope.pct, f.risk.score]).toEqual(["Hold", 3, false, "97%", 51]);
    expect(f.bounce.blocking).toContain("Palmgate Al Ain has no sell-out target");
  });
  it("routes the other waiting plans by the matrix, and a small plan has no authority step", () => {
    expect(facts(w, "PRM-2026-0170").route).toMatchObject({ why: "AED 150K–500K", next: "Goes to the Head of Sales next: between AED 150,000 and AED 500,000 at a key account", approverName: "Nadia Khoury" });
    expect(facts(w, "PRM-2026-0163").route).toMatchObject({ why: "Listing fees and loyalty co-op", next: "Goes to the Head of Sales next: listing in the plan" });
    const small = { plannedSpend: 90_000, mechanicIds: ["mech-price-off"], partnerId: "rp-souqline" };
    const a = { requiredLevel: 0 as const, steps: ["funds" as const], authorityRequired: 0 as const, next: "none" as const, matchedRuleIds: ["auth-1"], label: "Below AED 150K: funds step only", approverTitle: null, fallback: false };
    expect(routeView(w, small, a)).toMatchObject({ why: "Below AED 150K", next: "The funds step is the last one: below AED 150,000", approverName: null });
  });
  it("names envelopes short, waits from the right instant and averages days", () => {
    expect(envelopeShortName("Halden FY27 H1 Support")).toBe("Halden FY27 H1");
    const winter = w.promotions.find((p) => p.id === "PRM-2026-0157");
    expect(winter === undefined ? null : waitingSince(winter)).toBe("2026-09-17T10:30:00+04:00");
    expect(meanDays([["2026-09-01T00:00:00+04:00", "2026-09-03T12:00:00+04:00"], ["2026-09-01T00:00:00+04:00", "2026-09-02T00:00:00+04:00"]])).toBe(1.8);
    expect(meanDays([])).toBeNull();
    expect(approvalFacts(w, "PRM-NOPE", NOW)).toBeNull();
  });
});

describe("decision choices", () => {
  it("offers approve, approve with note and send back at funds review (no reject on the spine, D101)", () => {
    const funds = decisionChoices({ amount: 610_000, ownerName: "Rania Aziz", nextApprover: "Tariq Al Mansoori, General Manager" });
    expect(funds.map((c) => c.button)).toEqual(["Approve funds · AED 610,000", "Approve with note · AED 610,000", "Send back to Rania Aziz"]);
    expect(funds[0].effect).toBe("It goes to Tariq Al Mansoori, General Manager next.");
    const last = decisionChoices({ amount: 610_000, ownerName: "Rania Aziz", nextApprover: null });
    expect(last.map((c) => c.kind)).toEqual(["approve", "approve_with_note", "send_back"]);
    expect(last[0]).toMatchObject({ button: "Approve funds · AED 610,000", effect: "It is approved next and the agreement is issued." });
  });
  it("maps each decision to its write exhaustively; an unknown kind refuses instead of approving (regress-03)", () => {
    expect([decisionWrite("approve"), decisionWrite("approve_with_note"), decisionWrite("send_back")]).toEqual(["approve", "approve", "send_back"]);
    expect(() => decisionWrite("reject" as never)).toThrow("Unknown decision reject: nothing was written.");
  });
  it("needs a note for everything but a plain approve", () => {
    expect([noteRequired("approve"), noteRequired("approve_with_note"), noteRequired("send_back")]).toEqual([false, true, true]);
    expect([decisionReady("approve", ""), decisionReady("approve_with_note", "  "), decisionReady("send_back", "Too deep a discount")]).toEqual([true, false, true]);
  });
});
