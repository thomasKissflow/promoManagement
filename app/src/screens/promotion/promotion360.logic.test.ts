import { describe, expect, it } from "vitest";
import { envelopeWithPlan, executionStatus, upliftReview } from "@/domain/engines";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { promotion360View, tabsFor } from "./promotion360.logic";

describe("promotion360View", () => {
  const w = buildSeedWorld();
  const r0docs = () => w.settlements.find((s) => s.id === "STL-2026-0306")?.postingSet?.lines.length;
  const v = promotion360View(w, "PRM-2026-0142", DEMO_DESIGN_NOW);
  if (v === null) throw new Error("Summer Chill missing");

  it("tells Summer Chill's story: Halden × Palmgate, AED 420,000, price-off 252,000 and display 168,000", () => {
    expect([v.promotion.name, v.partnerName, v.principalName, v.promotion.plannedSpend]).toEqual(["Summer Chill", "Palmgate Hypermarkets", "Halden Beverages", 420_000]);
    expect(v.mix.map((m) => [m.mechanicId, m.spend])).toEqual([["mech-price-off", 252_000], ["mech-display", 168_000]]);
    expect(v.lines).toHaveLength(17);
  });
  it("lists Summer Chill's decisions of record in time order: funds, the levels of record, the principal, then each round's finance review and posting (D113)", () => {
    expect(v.approvals.map((a) => [a.label, a.decision, a.byName, a.at])).toEqual([
      ["Funds step", "Approved with note", "Arjun Menon", "2026-05-15T10:30:00+04:00"],
      ["Level 2 · Sales Manager", "Approved", "Khalid Nasser", "2026-05-16T14:00:00+04:00"],
      ["Level 4 · Commercial Director", "Approved", "Tariq Al Mansoori", "2026-05-17T16:00:00+04:00"],
      ["Principal approval", "Approved", "Daniel Brooks", "2026-05-18T12:00:00+04:00"],
      // Pre-rebase rounds: the settlement is their finance review of record; posting approval has no approver on record.
      ["Finance review · round 1", "Sent to posting", "Straight-Through Settler", "2026-08-12T02:15:00+04:00"],
      ["Posting approval · round 1", "Approved and posted", "an approver not on record (pre-rebase)", "2026-08-12T03:15:00+04:00"],
      ["Finance review · round 2", "Sent to posting", "Straight-Through Settler", "2026-09-24T02:05:00+04:00"]
    ]);
    expect(v.approvals.at(-1)?.note).toMatch(/^Round reversed: /);
  });
  it("computes the envelope, execution and review with the 2C engines", () => {
    expect(v.budget).toEqual(envelopeWithPlan(v.promotion, w.supportEnvelopes, w));
    expect(v.execution).toEqual(executionStatus(v.promotion, w.evidence, w.storeVisits));
    expect(v.review?.upliftPct).toBe(upliftReview(w, "PRM-2026-0142").upliftPct);
  });
  it("draws the spine from PG Stage Map (D62): Summer Chill in execution, the evidence warning on Execution, the dispute-free deductions on Finance review", () => {
    expect([v.spine?.stageCode, v.spine?.stageLabel, v.spine?.groupLabel]).toEqual(["ACT.EXEC", "In execution", "In market"]);
    expect(v.spine?.steps.map((s) => [s.label, s.state])).toEqual([
      ["Request", "done"], ["Approval", "done"], ["Principal", "done"], ["Approved", "done"], ["Execution", "current"], ["Finance review", "future"], ["Posting", "future"], ["Principal acceptance", "future"], ["Review", "future"], ["Completed", "future"]
    ]);
    expect(v.spine?.steps.find((s) => s.key === "execution")).toMatchObject({ flag: "warn", note: "In execution; Evidence 11/14" });
    expect(v.spine?.steps.find((s) => s.key === "finance")).toMatchObject({ flag: "ok", note: "No open disputes" });
    expect(v.spine?.steps.find((s) => s.key === "posting")).toMatchObject({ flag: "ok", note: "1 of 2 rounds posted" });
  });
  it("puts both sides of the money in one ledger: 468,200 + 22,800 deducted by Palmgate, 22,800 posted (Round 1), nothing claimed from Halden yet", () => {
    expect(v.ledger.retailer.deducted).toBe(468_200 + 22_800);
    // Only posted rounds credit (D54): Round 1 (pre-rebase) 22,800; the overnight 277,400 was reversed before posting.
    expect(v.ledger.retailer.settled).toBe(22_800);
    expect(v.ledger.principal).toEqual({ claimed: 0, confirmed: 0, paid: 0 });
    expect(v.livePack).toMatchObject({ id: "CP-2026-014", status: "draft" });
    expect(v.claims.map((c) => [c.claim.id, c.stageLabel, c.linked, c.settled])).toEqual([["DN-PG-2291", "Matching", false, 0], ["DN-PG-2244", "Closed", true, 22_800]]);
    expect(v.rounds.map((r) => [r.id, r.round, r.attempt, r.state, r.gross, r.preRebase, r.documents.length])).toEqual([["STL-2026-0306", 1, 1, "posted", 22_800, true, r0docs()], ["STL-2026-0318", 2, 1, "reversed", 277_400, true, 4]]);
    expect(v.acceptance).toBeNull();
    expect(v.verdict?.id).toBe("AI-RV-SC-PRM-2026-0142");
    expect(v.activity.length).toBeGreaterThan(3);
  });
  it("switches panels by role and returns null for an unknown promotion", () => {
    expect(tabsFor("principal")).not.toContain("approvals");
    expect(tabsFor("claims")[0]).toBe("claims");
    expect(tabsFor("trade")[0]).toBe("plan");
    expect([...tabsFor("trade")].sort()).toEqual([...tabsFor("claims")].sort());
    expect(promotion360View(w, "PRM-0000-0000", DEMO_DESIGN_NOW)).toBeNull();
  });
});

describe("promotion360View after the posting (Acts 3–4 on the new spine)", () => {
  it("reads Round 2 posted at 421,400 with its four documents, and the principal's acceptance", async () => {
    const { freshServices, toPrincipalAcceptance } = await import("../shared/flows.testkit");
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    await svc.tradeActivities.principalAccept("PRM-2026-0142", { byPersonId: "ps-daniel", comment: null });
    const v = promotion360View(svc.debugWorld(), "PRM-2026-0142", DEMO_DESIGN_NOW);
    expect(v?.spine?.stageLabel).toBe("Review");
    expect(v?.rounds.filter((r) => r.state === "posted").map((r) => [r.round, r.gross, r.documents])).toEqual([
      [1, 22_800, expect.any(Array)], [2, 421_400, ["Customer credit note", "Fund draw", "Distributor share", "Margin adjustment"]]
    ]);
    expect(v?.ledger.retailer.settled).toBe(444_200);
    expect(v?.acceptance).toMatchObject({ required: true, text: expect.stringMatching(/^Accepted by Halden Beverages/) });
    expect(v?.spine?.steps.find((s) => s.key === "principal_acceptance")).toMatchObject({ state: "done", flag: "ok" });
    // The principal sees what Proof acceptance shows: the credit note and its fund draw, never the distributor's share or margin (ui-2).
    const asPrincipal = promotion360View(svc.debugWorld(), "PRM-2026-0142", DEMO_DESIGN_NOW, "principal");
    const r2 = asPrincipal?.rounds.find((r) => r.round === 2 && r.state === "posted");
    expect(r2?.documents).toEqual(["Customer credit note", "Fund draw"]);
    expect(r2?.erpNumbers ?? "").not.toMatch(/SIM-DS|SIM-MA/);
    expect(asPrincipal?.rounds.flatMap((r) => r.documents).some((d) => d === "Distributor share" || d === "Margin adjustment")).toBe(false);
  });
});
