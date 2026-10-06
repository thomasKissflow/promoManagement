import { describe, expect, it } from "vitest";
import type { Promotion } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { approvalDecisionsOfRecord, authorityDecisionsBy, decisionsOfRecord, finalApprovalAt, type DecisionOfRecord } from "./decisionRecord";

const w = buildSeedWorld();
const promo = (id: string): Promotion => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};
const who = (d: DecisionOfRecord) => (d.by === null ? null : d.by.kind === "human" ? d.by.personId : d.by.agent);
const row = (d: DecisionOfRecord) => [d.step, d.level ?? d.round, d.outcome, who(d), d.at];

describe("decisions of record on the seed (close fix-B, D113)", () => {
  it("0133 Ramadan 2026: funds review, the levels of record (not the legacy authority entry), the principal, two pre-rebase rounds", () => {
    expect(decisionsOfRecord(promo("PRM-2026-0133"), w).map(row)).toEqual([
      ["funds", null, "approved_with_note", "ps-arjun", "2026-05-09T10:30:00+04:00"],
      ["level", 2, "approved", "ps-khalid", "2026-05-10T14:00:00+04:00"],
      ["level", 4, "approved", "ps-tariq", "2026-05-11T16:00:00+04:00"],
      ["principal", null, "approved", "ps-claire", "2026-05-12T12:00:00+04:00"],
      ["finance_review", 1, "approved", "straight_through_settler", "2026-08-07T02:20:00+04:00"],
      ["posting", 1, "approved", null, "2026-08-07T03:20:00+04:00"],
      ["finance_review", 2, "approved", "ps-mariam", "2026-08-20T11:00:00+04:00"],
      ["posting", 2, "approved", null, "2026-08-20T12:00:00+04:00"]
    ]);
    // The legacy authority entry named the same person at the same instant; the level of record says which level.
    expect(promo("PRM-2026-0133").approvals.find((a) => a.step === "authority")).toMatchObject({ byId: "ps-tariq", at: "2026-05-11T16:00:00+04:00" });
  });

  it("0131: the level-2 approver of record is Grace, where the legacy entry said Nadia (review finding 12)", () => {
    expect(approvalDecisionsOfRecord(promo("PRM-2026-0131"), w).map(row)).toEqual([
      ["funds", null, "approved_with_note", "ps-arjun", "2026-05-07T10:30:00+04:00"],
      ["level", 2, "approved", "ps-grace", "2026-05-09T16:00:00+04:00"],
      ["principal", null, "approved", "ps-daniel", "2026-05-10T12:00:00+04:00"]
    ]);
  });

  it("0172 returned by the principal: the levels stand, the principal's decision is a dispute with its reason, and the plan is not approved", () => {
    const p = promo("PRM-2026-0172");
    expect(approvalDecisionsOfRecord(p, w).map((d) => [d.step, d.level, d.outcome, who(d)])).toEqual([["level", 2, "approved", "ps-khalid"], ["level", 4, "approved", "ps-tariq"], ["principal", null, "disputed", "ps-claire"]]);
    expect(approvalDecisionsOfRecord(p, w).at(-1)?.note).toBe(p.tradeActivity?.principalDecision?.reason);
    expect(finalApprovalAt(p, w)).toBeNull();
    // No funds review ran: Tariq's level 4 is timed from Khalid's level 2.
    expect(authorityDecisionsBy(p, "ps-tariq", w).map((x) => [x.decision.level, x.since, x.decision.at])).toEqual([[4, "2026-09-21T14:00:00+04:00", "2026-09-22T16:00:00+04:00"]]);
  });

  it("0161, level 4 alone: Tariq's decision is timed from funds review; the plan was approved when the principal approved", () => {
    const p = promo("PRM-2026-0161");
    expect(authorityDecisionsBy(p, "ps-tariq", w).map((x) => [x.decision.level, x.since, x.decision.at])).toEqual([[4, "2026-09-05T10:30:00+04:00", "2026-09-07T16:00:00+04:00"]]);
    expect(finalApprovalAt(p, w)).toBe("2026-09-08T12:00:00+04:00");
  });

  it("0137, no level runs: the plan was approved by the principal after funds review", () => {
    expect(approvalDecisionsOfRecord(promo("PRM-2026-0137"), w).map((d) => d.step)).toEqual(["funds", "principal"]);
    expect(finalApprovalAt(promo("PRM-2026-0137"), w)).toBe("2026-05-22T06:30:00+04:00");
  });

  it("a send-back or a rejection at funds review is a decision of record; nothing approved, no final approval", () => {
    expect(approvalDecisionsOfRecord(promo("PRM-2026-0156"), w).map(row)).toEqual([["funds", null, "sent_back", "ps-arjun", "2026-09-10T10:30:00+04:00"]]);
    expect(approvalDecisionsOfRecord(promo("PRM-2026-0168"), w).map((d) => d.outcome)).toEqual(["rejected"]);
    expect([finalApprovalAt(promo("PRM-2026-0156"), w), finalApprovalAt(promo("PRM-2026-0168"), w)]).toEqual([null, null]);
  });

  it("a promotion off the spine keeps its legacy trail, authority entries included", () => {
    const { tradeActivity: _, ...legacy } = promo("PRM-2026-0133");
    expect(approvalDecisionsOfRecord(legacy as Promotion, w).map((d) => [d.step, who(d)])).toEqual([["funds", "ps-arjun"], ["authority", "ps-tariq"]]);
    expect(authorityDecisionsBy(legacy as Promotion, "ps-tariq", w).map((x) => [x.decision.step, x.since])).toEqual([["authority", "2026-05-09T10:30:00+04:00"]]);
  });
});
