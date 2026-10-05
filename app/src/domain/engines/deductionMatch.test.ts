// Deduction-to-activity-line matching (T3.2-07), on the S3 seed world.
import { describe, expect, it } from "vitest";
import type { ClaimLine, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { accountMatches, candidateActivityLines, classifyDeduction, deductionLinkPatch, linkRefusal, matchDeduction, matchDeductionLine } from "./deductionMatch";

function find<T extends { id: string }>(xs: T[], id: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`missing ${id}`);
  return x;
}
const activity = (w: World, id: string) => find(w.promotions, id) as TradeActivity;

describe("DN-PG-2291 → Summer Chill's activity lines", () => {
  const w = buildSeedWorld();
  const m = matchDeduction(w, "DN-PG-2291");
  it("matches L1–L3 at confidence 1.00 and L4 (the gate holds 3 stores), and reads L5 as the duplicate of DN-PG-2244-L1", () => {
    expect(m.lines.map((l) => [l.claimLineId, l.status, l.activityId])).toEqual([
      ["DN-PG-2291-L1", "matched", "PRM-2026-0142"], ["DN-PG-2291-L2", "matched", "PRM-2026-0142"], ["DN-PG-2291-L3", "matched", "PRM-2026-0142"],
      ["DN-PG-2291-L4", "matched", "PRM-2026-0142"], ["DN-PG-2291-L5", "duplicate", null]
    ]);
    expect(m.lines.slice(0, 3).map((l) => l.confidence)).toEqual([1, 1, 1]);
    expect(m.lines[0].activityLineIds).toEqual(["PRM-2026-0142-L1"]);
    expect(m.lines[3].activityLineIds).toHaveLength(14);
    expect([m.lines[3].match?.gate.verifiedStoreIds.length, m.lines[3].match?.gate.heldAmount]).toEqual([11, 36_000]);
    expect(m.lines[4].duplicateOfLineId).toBe("DN-PG-2244-L1");
  });
  it("classifies it Matched: 445,400 matched, 22,800 duplicate, nothing unmatched (D58)", () => {
    expect([m.matchedAmount, m.duplicateAmount, m.unmatchedAmount, m.classification, m.activityIds]).toEqual([445_400, 22_800, 0, "matched", ["PRM-2026-0142"]]);
    expect(m.matchedAmount + m.duplicateAmount).toBe(468_200);
  });
  it("leaves out the other Palmgate activity with a display at those stores: its brand is not the line's (0149, Verdalia)", () => {
    const c = m.lines[3].candidates.find((x) => x.activityId === "PRM-2026-0149");
    expect(c?.rejected).toBe("brand not on the activity line or not under its principal");
  });
});

describe("the hard filters", () => {
  it("never matches a deduction from another account", () => {
    const w = buildSeedWorld();
    // DF-CLM-0612 is Dunefresh's: re-addressed to Souqline, no Souqline activity has an Orange price-off line in the window.
    find(w.claims, "DF-CLM-0612").partnerId = "rp-souqline";
    const r = matchDeductionLine(w, "DF-CLM-0612-L1");
    expect(r.status).toBe("unmatched");
    expect(r.candidates.every((c) => find(w.promotions, c.activityId).partnerId === "rp-souqline")).toBe(true);
    expect(accountMatches(w, "rp-dunefresh", null, activity(w, "PRM-2026-0142"))).toBe(false);
  });
  it("matches a chain-level activity from an account of that chain and from its settlement account", () => {
    const w = buildSeedWorld();
    const sc = activity(w, "PRM-2026-0142");
    expect([sc.tradeActivity.accountLevel, sc.tradeActivity.settlementAccount]).toEqual(["chain", "STA-2001"]);
    expect(accountMatches(w, "rp-palmgate", null, sc)).toBe(true);
    expect(accountMatches(w, "rp-other", "STA-2001", sc)).toBe(true);
  });
  it("never links to an activity past finance review (D63): its lines read Unmatched with the reason", () => {
    const w = buildSeedWorld();
    expect(linkRefusal(activity(w, "PRM-2026-0131"))).toBe("activity past finance review");
    expect(linkRefusal(activity(w, "PRM-2026-0145"))).toBeNull();
    activity(w, "PRM-2026-0147").tradeActivity.stageCode = "ACT.POST_APPR";
    const r = matchDeductionLine(w, "DF-CLM-0612-L1");
    expect(r.status).toBe("unmatched");
    // Every candidate says why: the activity past finance review, and the New Year stack outside the window.
    expect(r.reason).toBe("Unmatched: PRM-2026-0147: activity past finance review; PRM-2026-0158: period outside the activity window.");
  });
  it("refuses a line outside the activity window", () => {
    const w = buildSeedWorld();
    Object.assign(find(w.claimLines, "DF-CLM-0613-L1"), { periodStart: "2026-10-01T00:00:00+04:00", periodEnd: "2026-10-20T00:00:00+04:00" });
    expect(matchDeductionLine(w, "DF-CLM-0613-L1").candidates.find((c) => c.activityId === "PRM-2026-0144")?.rejected).toBe("period outside the activity window");
  });
  it("reads a line already claimed through execution as a duplicate and blocks the link (decision 28)", () => {
    const w = buildSeedWorld();
    const line = find(w.promotionLines, "PRM-2026-0147-L1");
    if (line.tradeLine === undefined) throw new Error("no trade line");
    line.tradeLine.claim = { ...line.tradeLine.claim, customerInvoiceNo: "DF-0612-1", claimAmountGross: 48_300 };
    const r = matchDeductionLine(w, "DF-CLM-0612-L1");
    expect([r.status, r.alreadyClaimedExecution]).toEqual(["duplicate", { activityLineId: "PRM-2026-0147-L1", invoiceNo: "DF-0612-1" }]);
  });
  it("sends a tie to the exception queue", () => {
    const w = buildSeedWorld();
    // A twin of PRM-2026-0147 (same account, lines and window) scores exactly the same.
    const twin = structuredClone(activity(w, "PRM-2026-0147"));
    twin.id = "PRM-2026-0999";
    w.promotions.push(twin);
    w.promotionLines.push(...w.promotionLines.filter((l) => l.promotionId === "PRM-2026-0147").map((l) => ({ ...structuredClone(l), id: l.id.replace("0147", "0999"), promotionId: twin.id })));
    const r = matchDeductionLine(w, "DF-CLM-0612-L1");
    expect([r.status, r.tie, r.reason]).toEqual(["unmatched", true, "PRM-2026-0147 and PRM-2026-0999 match equally well: the exception queue decides."]);
  });
  it("finds candidate lines by mechanic, then SKU, the named stores, or a storeless line", () => {
    const w = buildSeedWorld();
    const lines = w.promotionLines.filter((l) => l.promotionId === "PRM-2026-0144");
    expect(candidateActivityLines(lines, find(w.claimLines, "DF-CLM-0614-L1")).map((l) => l.storeId)).toEqual(["st-df-jumeirah", "st-df-karama", "st-df-business-bay", "st-df-al-khan", "st-df-khalidiyah"]);
    expect(candidateActivityLines(lines, { mechanicId: "mech-flyer", skuId: null, storeIds: [] })).toHaveLength(1);
  });
});

describe("the six overnight deductions", () => {
  it("each match the activity the Exception Queue Worker proposes, at confidence 1.00 except Summer Chill's held display", () => {
    const w = buildSeedWorld();
    const overnight = ["DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"];
    for (const id of overnight) {
      const m = matchDeduction(w, id);
      expect(m.activityIds, id).toEqual([find(w.claims, id).deduction?.proposedActivityId]);
      const others = m.lines.filter((l) => l.status === "matched" && l.claimLineId !== "DN-PG-2291-L4");
      expect(others.every((l) => l.confidence === 1), id).toBe(true);
    }
  });
});

describe("classification (D58)", () => {
  it("is Matched, Partially matched or Unmatched", () => {
    expect([classifyDeduction({ matched: 10, unmatched: 0 }), classifyDeduction({ matched: 10, unmatched: 5 }), classifyDeduction({ matched: 0, unmatched: 5 })]).toEqual(["matched", "partially_matched", "unmatched"]);
  });
});

describe("the link (Act 2): Deduction Link section and cumulative line claims", () => {
  it("writes Claim_Source = Deduction, DN-PG-2291 and 468,200 claimed over every linked deduction; Lemon Mint is 22,800 + 78,000", () => {
    const w = buildSeedWorld();
    const sc = activity(w, "PRM-2026-0142");
    const lines = w.promotionLines.filter((l) => l.promotionId === sc.id);
    const matched = w.claimLines.filter((l: ClaimLine) => ["DN-PG-2244", "DN-PG-2291"].includes(l.claimId) && l.match?.matchStatus === "matched");
    const p = deductionLinkPatch({ activity: sc, activityLines: lines, deduction: { id: "DN-PG-2291", statementReference: "DN-PG-2291", statementAmount: 468_200, documentName: "DN-PG-2291.pdf" }, matchedLines: matched });
    expect(p.deduction).toMatchObject({ claimSource: "deduction", deductionId: "DN-PG-2291", statementAmount: 468_200, deductionClaimAmount: 468_200, deductionInvoiceNo: "PG-PO-7810" });
    expect([p.lineClaims["PRM-2026-0142-L1"].claimAmountGross, p.lineClaims["PRM-2026-0142-L2"].claimAmountGross, p.lineClaims["PRM-2026-0142-L2"].customerInvoiceNo]).toEqual([99_400, 100_800, "PG-PO-7731, PG-PO-7811"]);
    expect(Object.keys(p.lineClaims)).toHaveLength(17);
    expect(p.totals.gross).toBe(468_200);
  });
});
