// The proof gate on a trade activity's own lines (rebase design v2 §2.4 ACT.EXEC / EXEC_LATE, §4 evidence gate, D56):
// the facts each line's rule needs, read from the world (verified stores for photo lines, sell-out and invoiced cases
// in the window for quantity lines), handed to proofGate. Shared by the services' submit from execution and the
// Execution & proof screen, so the screen shows exactly what the submit will check. Also the projection of a line-claim
// edit onto the lines (base and tax at the line's rate), for a re-check before the edit is written. Pure.
import type { ActivityLineClaim, IsoDateTime, PromotionLine, TradeActivity, World } from "@/domain/types";
import { executionStatus } from "./evidenceGate";
import { lineClaimFrom, proofGate, type ProofGateLine, type ProofGateResult } from "./lineClaims";

export type ActivityProofWorld = Pick<World, "promotionLines" | "mechanics" | "evidence" | "storeVisits" | "sellOut" | "erpInvoices" | "activityTypes">;

/** One line-claim edit, as the screens and services take it. */
export interface LineClaimEdit {
  lineId: string;
  customerInvoiceNo?: string | null;
  contractNo?: string | null;
  claimAmountGross: number;
  proofRef?: string | null;
  proofAt?: string | null;
  invoiceDate?: string | null;
}

const text = (v: string | null | undefined): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** The claim a line would hold after the edit (the same rules as the services' write: proof status from the reference). */
export function projectLineClaim(prev: ActivityLineClaim, ratePct: number, c: LineClaimEdit): ActivityLineClaim {
  const proofRef = c.proofRef === undefined ? prev.proofRef : text(c.proofRef);
  const next = lineClaimFrom(Math.round(c.claimAmountGross * 100) / 100, ratePct, {
    customerInvoiceNo: c.customerInvoiceNo === undefined ? prev.customerInvoiceNo : text(c.customerInvoiceNo),
    contractNo: c.contractNo === undefined ? prev.contractNo : text(c.contractNo),
    proofRef,
    proofStatus: proofRef === null ? (c.claimAmountGross > 0 ? "none" : null) : prev.proofStatus === "verified" && prev.proofRef === proofRef ? "verified" : "submitted",
    proofAt: c.proofAt === undefined ? prev.proofAt : c.proofAt,
    invoiceDate: c.invoiceDate === undefined ? prev.invoiceDate : c.invoiceDate
  });
  return c.claimAmountGross === 0 ? { ...next, claimAmountGross: null, claimBase: null, claimTax: null } : next;
}

/** The activity's lines with the edits applied (other lines untouched; the input is not changed). */
export function projectLineClaims(lines: readonly PromotionLine[], edits: readonly LineClaimEdit[]): PromotionLine[] {
  return lines.map((l) => {
    const e = edits.find((x) => x.lineId === l.id);
    if (e === undefined || l.tradeLine === undefined) return l;
    return { ...l, tradeLine: { ...l.tradeLine, claim: projectLineClaim(l.tradeLine.claim, l.tradeLine.taxRatePct, e) } };
  });
}

/** The gate's input lines for an activity: each line's rule facts from the world. */
export function activityProofLines(p: TradeActivity, w: ActivityProofWorld): ProofGateLine[] {
  const verified = new Set(executionStatus(p, w.evidence, w.storeVisits).verifiedStoreIds);
  const inWindow = (d: string) => d >= p.start.slice(0, 10) && d <= p.end.slice(0, 10);
  return w.promotionLines
    .filter((l) => l.promotionId === p.id && l.tradeLine !== undefined)
    .map((l) => {
      const tl = l.tradeLine as NonNullable<typeof l.tradeLine>;
      const evidence = w.mechanics.find((m) => m.id === l.mechanicId)?.claimRule.evidence ?? "document";
      const sold = l.skuId === null ? 0 : w.sellOut.filter((x) => x.skuId === l.skuId && x.partnerId === p.partnerId && inWindow(x.weekStart.slice(0, 10))).reduce((a, x) => a + x.units, 0);
      const invoiced = l.skuId === null ? 0 : w.erpInvoices.filter((i) => i.partnerId === p.partnerId && inWindow(i.invoiceDate.slice(0, 10))).flatMap((i) => i.lines).filter((x) => x.skuId === l.skuId).reduce((a, x) => a + x.qty, 0);
      return {
        activityLineId: l.id, lineType: tl.lineType, mechanicEvidence: evidence, storeId: l.storeId, amountInclTax: tl.amountInclTax, claim: tl.claim,
        photoVerified: l.storeId === null ? verified.size > 0 : verified.has(l.storeId), soldQty: sold, invoicedQty: invoiced
      };
    });
}

/** The proof gate the submit from execution checks, on the activity's lines as they stand (`today` passed in: engines read no clock). */
export function activityProofGate(p: TradeActivity, w: ActivityProofWorld, today: IsoDateTime): ProofGateResult {
  const type = w.activityTypes.find((t) => t.id === p.tradeActivity.activityTypeId);
  return proofGate({ typeProof: type?.proofRule ?? "document", isSellOut: p.tradeActivity.isSellOut, start: p.start, today, lines: activityProofLines(p, w) });
}
