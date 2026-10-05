// Per-line claims and the proof gate (T3.2-04), on Summer Chill's seeded lines.
import { describe, expect, it } from "vitest";
import { EMPTY_LINE_CLAIM, type PromotionLine, type TradeActivity, type World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { allocateClaimLine, claimTotals, cumulativeLineGross, lineClaimCap, lineClaimFrom, lineProofRule, proofGate, proofRefRequired, type ProofGateLine } from "./lineClaims";

const w = buildSeedWorld();
const find = <T extends { id: string }>(xs: T[], id: string): T => {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(id);
  return x;
};
const sc = find(w.promotions, "PRM-2026-0142") as TradeActivity;
const scLines = w.promotionLines.filter((l) => l.promotionId === sc.id);
const evidenceOf = (w: World, l: PromotionLine) => find(w.mechanics, l.mechanicId).claimRule.evidence;

describe("line proof rules per activity type", () => {
  it("takes the mechanic's proof on quantity lines: sell-out on price-off, photo on display, invoices on volume and free goods", () => {
    expect(sc.tradeActivity.activityTypeId).toBe("at-off-shelf");
    const typeProof = find(w.activityTypes, "at-off-shelf").proofRule;
    expect(scLines.slice(0, 4).map((l) => lineProofRule(typeProof, evidenceOf(w, l), l.tradeLine?.lineType ?? "quantity", l.storeId !== null))).toEqual(["sell_out", "sell_out", "sell_out", "photo"]);
    expect(lineProofRule("invoice", "erp_invoice", "quantity", false)).toBe("invoice");
  });
  it("gives a lump-sum line the type's rule: photo only with a store, else a document reference; document is first-class", () => {
    expect([lineProofRule("photo", "photo", "lump_sum", true), lineProofRule("photo", "photo", "lump_sum", false), lineProofRule("document", "photo", "lump_sum", false)]).toEqual(["photo", "document", "document"]);
    expect([proofRefRequired("document", "photo"), proofRefRequired("photo", "document"), proofRefRequired("sell_out", "photo")]).toEqual([true, true, false]);
  });
});

describe("the per-line cap (D56)", () => {
  it("caps a display store at its amount incl. tax (12,600) and lifts it on sell-out-paid price-off and on sell-out activities", () => {
    const display = scLines[3];
    expect([display.tradeLine?.amountInclTax, lineClaimCap(display.tradeLine?.amountInclTax ?? 0, "photo", false).cap]).toEqual([12_600, 12_600]);
    expect(lineClaimCap(88_200, "sell_out", false)).toMatchObject({ cap: null, lifted: true });
    expect(lineClaimCap(12_600, "photo", true)).toMatchObject({ cap: null, lifted: true });
    // Summer Chill's display claim (14 stores × 12,000 = 168,000) is within 14 × 12,600 = 176,400.
    expect(scLines.filter((l) => l.mechanicId === "mech-display").reduce((a, l) => a + (l.tradeLine?.amountInclTax ?? 0), 0)).toBe(176_400);
  });
});

describe("line claims: base = gross ÷ (1 + rate), totals are sums, amounts cumulative over rounds (D54)", () => {
  it("splits Summer Chill's lines after Act 3: Orange 99,400; Lemon Mint 100,800 cumulative; Apple 100,000; 12 display stores 144,000; 2 conceded stores 0", () => {
    const line = (id: string) => find(w.claimLines, id);
    const conceded = ["st-pg-silicon-oasis", "st-pg-al-qusais"];
    const allocations = [
      ...allocateClaimLine(line("DN-PG-2244-L1"), scLines),
      ...allocateClaimLine(line("DN-PG-2291-L1"), scLines),
      ...allocateClaimLine(line("DN-PG-2291-L2"), scLines),
      ...allocateClaimLine(line("DN-PG-2291-L3"), scLines),
      // Act 3: 24,000 conceded for Silicon Oasis and Al Qusais; Motor City proven.
      ...allocateClaimLine({ ...line("DN-PG-2291-L4"), recoveredAmount: 24_000 }, scLines, { excludedStoreIds: conceded })
    ];
    const gross = cumulativeLineGross(allocations);
    expect([gross.get("PRM-2026-0142-L1"), gross.get("PRM-2026-0142-L2"), gross.get("PRM-2026-0142-L3")]).toEqual([99_400, 100_800, 100_000]);
    const display = scLines.filter((l) => l.mechanicId === "mech-display");
    expect(display.filter((l) => gross.get(l.id) === 12_000)).toHaveLength(12);
    expect(display.filter((l) => gross.get(l.id) === 0).map((l) => l.storeId)).toEqual(conceded);
    const claims = scLines.map((l) => lineClaimFrom(gross.get(l.id) ?? 0, l.tradeLine?.taxRatePct ?? 0));
    expect(claims[0]).toMatchObject({ claimAmountGross: 99_400, claimBase: 94_666.67, claimTax: 4_733.33 });
    expect(claimTotals(claims).gross).toBe(444_200);
  });
  it("puts the fils of an uneven store split on the first claimed store, so the allocation adds up", () => {
    const out = allocateClaimLine({ claimedAmount: 100, recoveredAmount: 0, writtenOffAmount: 0, promotionLineIds: ["a", "b", "c"] }, [{ id: "a", storeId: "s1" }, { id: "b", storeId: "s2" }, { id: "c", storeId: "s3" }]);
    expect(out.map((x) => x.gross)).toEqual([33.34, 33.33, 33.33]);
  });
});

describe("the proof gate at execution", () => {
  const typeProof = "photo" as const;
  const gateLine = (l: PromotionLine, claim: Partial<typeof EMPTY_LINE_CLAIM>, extra: Partial<ProofGateLine> = {}): ProofGateLine => ({
    activityLineId: l.id, lineType: l.tradeLine?.lineType ?? "quantity", mechanicEvidence: evidenceOf(w, l), storeId: l.storeId, amountInclTax: l.tradeLine?.amountInclTax ?? 0,
    claim: { ...EMPTY_LINE_CLAIM, ...claim }, ...extra
  });
  const orange = scLines[0];
  const albarsha = scLines[3];
  it("passes a proven price-off and a verified display store within its cap", () => {
    const r = proofGate({
      typeProof, isSellOut: false, start: sc.start, today: "2026-09-24T09:00:00+04:00",
      lines: [gateLine(orange, { claimAmountGross: 99_400, customerInvoiceNo: "PG-PO-7810" }, { soldQty: 14_500 }), gateLine(albarsha, { claimAmountGross: 12_000 }, { photoVerified: true })]
    });
    expect([r.ok, r.issues, r.totals.gross]).toEqual([true, [], 111_400]);
  });
  it("refuses before the start, with no invoice no., an unverified store or a display store above its amount incl. tax", () => {
    const r = proofGate({
      typeProof, isSellOut: false, start: sc.start, today: "2026-06-30T09:00:00+04:00",
      lines: [gateLine(albarsha, { claimAmountGross: 13_000 }, { photoVerified: false })]
    });
    expect(r.ok).toBe(false);
    expect(r.issues).toEqual(["The activity has not started: a claim can be submitted from the start date.", "At least one proof is needed.", "At least one customer invoice no. is needed."]);
    expect(r.lines[0].issues).toEqual(["No verified photo for this line.", "AED 13,000 claimed is above the line's amount incl. tax (AED 12,600) by AED 400."]);
  });
  it("needs a proof reference on every line of a document-proof type", () => {
    const flyer = w.promotionLines.find((l) => l.promotionId === "PRM-2026-0144" && l.mechanicId === "mech-flyer") as PromotionLine;
    const line = { ...gateLine(flyer, { claimAmountGross: 5_000, customerInvoiceNo: "DF-INV-1" }), lineType: "lump_sum" as const };
    expect(proofGate({ typeProof: "document", isSellOut: false, start: "2026-08-10T00:00:00+04:00", today: "2026-09-24T09:00:00+04:00", lines: [line] }).lines[0].issues).toEqual(["No proof reference on this line."]);
    const ok = { ...line, claim: { ...line.claim, proofRef: "flyer-proof.pdf", proofStatus: "submitted" as const } };
    expect(proofGate({ typeProof: "document", isSellOut: false, start: "2026-08-10T00:00:00+04:00", today: "2026-09-24T09:00:00+04:00", lines: [ok] }).ok).toBe(true);
  });
});
