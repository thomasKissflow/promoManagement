// Plain words for stored enums, shared so every screen says the same thing.
import { PLAN_STANDING_LABEL, planStanding } from "@/domain/engines";
import type { ClaimFormat, DisputeReason, DisputeStatus, Promotion } from "@/domain/types";

export const DISPUTE_STATUS_LABEL: Record<DisputeStatus, string> = {
  raised: "Raised",
  with_retailer: "With retailer",
  responded: "Responded",
  resolved: "Resolved",
  written_off: "Written off"
};

export const DISPUTE_REASON_LABEL: Record<DisputeReason, string> = {
  missing_evidence: "Missing evidence",
  duplicate: "Duplicate",
  over_claim: "Over-claim",
  price_mismatch: "Price mismatch",
  not_in_plan: "Not in plan"
};

export const CLAIM_FORMAT_LABEL: Record<ClaimFormat, string> = {
  pdf_deduction_note: "PDF deduction note",
  excel_claim: "Excel claim",
  scanned_image: "Scanned image"
};

/**
 * A trade activity's status in words, from its stage code (D62/D95). At readiness (ACT.READY) the customer has accepted
 * and readiness runs: Scheduled, committed on both sides and waiting for its window (Act 8).
 */
export function promotionStatusLabel(p: Promotion): string {
  if (p.tradeActivity?.stageCode === "ACT.READY") return "Scheduled";
  return PLAN_STANDING_LABEL[planStanding(p)];
}
