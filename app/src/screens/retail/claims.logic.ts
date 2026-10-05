// The retail partner's own deductions (Palmgate's scope, depth; rebase T3.4, design v2 §5 Retail Partner): every
// deduction it raised, by any channel, its portal claims included (D36: it uploads, Claim Intake reads it in the
// distributor's session), where each stands (the deduction's stage, said in the partner's words), what has been
// validated and disputed, and the customer credit note once a round carrying its lines has posted (posting sets,
// Simulated ERP) — read only.
import { undecidedAmount } from "@/domain/engines";
import { DEDUCTION_LABELS, type Claim, type DeductionStageCode, type World } from "@/domain/types";

export const RETAIL_CLAIMS_KEYS = ["claims", "claimLines", "promotions", "settlements", "creditNotes", "people"] as const;
export type RetailClaimsSlice = Pick<World, (typeof RETAIL_CLAIMS_KEYS)[number]>;

/** The deduction's stage as the partner reads it. */
export const PARTNER_STAGE_LABEL: Record<DeductionStageCode, string> = {
  "DED.INTAKE": "Received", "DED.MATCH": "Being checked", "DED.UNIT_CLAIM": "Being checked", "DED.CLASSIFY": "Being checked", "DED.CLOSE": "Remainder in dispute", "DED.WRITEOFF": "Being checked", "DED.DONE": "Closed"
};
export const CLAIM_STATUS_LABEL: Record<Claim["status"], string> = { open: "Open", closed: "Closed", void: "Void" };

export interface RetailClaimRow {
  claim: Claim;
  /** The activity its lines are linked or matched to. */
  promotionName: string | null;
  statusLabel: string;
  closed: boolean;
  channelLabel: string;
  /** A portal claim the partner uploaded itself. */
  portal: boolean;
  claimed: number;
  validated: number;
  disputed: number;
  undecided: number;
  /** Carried by posted rounds (posting sets Posted in the Simulated ERP). */
  posted: number;
  /** The customer credit note of the latest posted round carrying its lines. */
  creditNoteId: string | null;
  /** The credit note has its own record to open (a round posted before the rebase or since). */
  creditNoteOpens: boolean;
}

export function retailClaimRows(w: RetailClaimsSlice, partnerId: string): RetailClaimRow[] {
  const posted = w.settlements.filter((s) => s.postingSet?.parkStatus === "posted").sort((a, b) => (a.postingSet?.postedAt ?? a.approvedAt).localeCompare(b.postingSet?.postedAt ?? b.approvedAt));
  return w.claims
    .filter((c) => c.partnerId === partnerId && c.status !== "void")
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id))
    .map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      const ids = new Set(lines.map((l) => l.id));
      const rounds = posted.filter((s) => s.allocations.some((a) => ids.has(a.lineId)));
      const last = rounds.at(-1) ?? null;
      const cnDoc = last?.postingSet?.lines.find((x) => x.document === "customer_credit_note")?.erpDocNo ?? null;
      const creditNoteId = last === null ? null : (cnDoc ?? last.creditNoteId);
      const d = c.deduction;
      const activityId = d?.linkedActivityIds[0] ?? lines.find((l) => l.match?.matchStatus === "matched" && l.promotionId !== null)?.promotionId ?? c.promotionId;
      return {
        claim: c,
        promotionName: activityId === null || activityId === undefined ? null : (w.promotions.find((p) => p.id === activityId)?.name ?? activityId),
        statusLabel: d === undefined ? CLAIM_STATUS_LABEL[c.status] : PARTNER_STAGE_LABEL[d.stageCode],
        closed: d === undefined ? c.status === "closed" : d.stageCode === "DED.DONE",
        channelLabel: d === undefined ? "" : DEDUCTION_LABELS.channel[d.channel],
        portal: d?.channel === "portal_claim",
        claimed: c.documentTotal,
        validated: lines.reduce((a, l) => a + l.acceptedAmount, 0),
        disputed: lines.reduce((a, l) => a + l.disputedAmount, 0),
        undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0),
        posted: rounds.reduce((a, s) => a + s.allocations.filter((x) => ids.has(x.lineId)).reduce((b, x) => b + x.amount, 0), 0),
        creditNoteId,
        creditNoteOpens: creditNoteId !== null && w.creditNotes.some((cn) => cn.id === creditNoteId && cn.status === "issued")
      };
    });
}
