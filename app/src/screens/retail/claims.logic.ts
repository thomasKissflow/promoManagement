// The retail partner's own claims (Palmgate's scope, depth): every deduction or claim it submitted, what has been
// validated, what is disputed, and the credit note once one is settled — read only.
import { undecidedAmount } from "@/domain/engines";
import type { Claim, World } from "@/domain/types";

export const RETAIL_CLAIMS_KEYS = ["claims", "claimLines", "promotions", "settlements", "creditNotes", "people"] as const;
export type RetailClaimsSlice = Pick<World, (typeof RETAIL_CLAIMS_KEYS)[number]>;

export const CLAIM_STATUS_LABEL: Record<Claim["status"], string> = { open: "Open", closed: "Closed", void: "Void" };

export interface RetailClaimRow {
  claim: Claim;
  promotionName: string | null;
  statusLabel: string;
  claimed: number;
  validated: number;
  disputed: number;
  undecided: number;
  /** The most recent live (not reversed) settlement's credit note, once one exists. */
  creditNoteId: string | null;
}

export function retailClaimRows(w: RetailClaimsSlice, partnerId: string): RetailClaimRow[] {
  const live = w.settlements.filter((s) => s.status !== "reversed").sort((a, b) => a.approvedAt.localeCompare(b.approvedAt));
  return w.claims
    .filter((c) => c.partnerId === partnerId && c.status !== "void")
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id))
    .map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      const settlement = [...live].reverse().find((s) => s.claimId === c.id) ?? null;
      const creditNote = settlement === null ? null : (w.creditNotes.find((cn) => cn.id === settlement.creditNoteId && cn.status === "issued") ?? null);
      return {
        claim: c,
        promotionName: c.promotionId === null ? null : (w.promotions.find((p) => p.id === c.promotionId)?.name ?? c.promotionId),
        statusLabel: CLAIM_STATUS_LABEL[c.status],
        claimed: c.documentTotal,
        validated: lines.reduce((a, l) => a + l.acceptedAmount, 0),
        disputed: lines.reduce((a, l) => a + l.disputedAmount, 0),
        undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0),
        creditNoteId: creditNote?.id ?? null
      };
    });
}
