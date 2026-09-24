import type { Actor, Aed, Id, IsoDateTime } from "./common";
import type { ClaimFormat } from "./master";

/** A downstream deduction or claim from a retail partner, in its own format. The id is its document number, e.g. "DN-PG-2291". */
export interface Claim {
  id: Id;
  partnerId: Id;
  principalId: Id;
  promotionId: Id | null;
  format: ClaimFormat;
  language: "en" | "ar" | "en+ar";
  channel: "partner_upload" | "email_inbox" | "whatsapp_inbox";
  sourceDocumentName: string;
  receivedAt: IsoDateTime;
  /** The total printed on the document. */
  documentTotal: Aed;
  /** Extraction confidence reported by the reader (AI or Kissflow native); null for manual entry. */
  intakeConfidence: number | null;
  intakeSource: "ai" | "kissflow_native" | "manual";
  status: "open" | "closed" | "void";
}

/**
 * One normalised claim line. Decisions are stored as amounts (BR8): the still-undecided amount is
 * claimedAmount − accepted − disputed − recovered − writtenOff, and "settled" comes from settlement allocations.
 */
export interface ClaimLine {
  id: Id;
  claimId: Id;
  lineNo: number;
  promotionId: Id | null;
  /** Plan lines this line claims against (a display line covers one line per store). */
  promotionLineIds: Id[];
  mechanicId: Id;
  skuId: Id | null;
  storeIds: Id[];
  description: string;
  /** The retailer's own line reference, used by duplicate detection. */
  retailerRef: string;
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  claimedQty: number;
  claimedAmount: Aed;
  acceptedAmount: Aed;
  /** Currently in an open dispute. */
  disputedAmount: Aed;
  /** Disputed, then conceded by the retailer: money kept by the distributor. */
  recoveredAmount: Aed;
  writtenOffAmount: Aed;
}

/** What a line was matched against (inputs only). Confidence and check states are computed by the 2C engine. */
export interface MatchResult {
  id: Id;
  claimLineId: Id;
  matchedAt: IsoDateTime;
  promotionLineIds: Id[];
  erpInvoiceIds: Id[];
  evidenceIds: Id[];
  /** Set by the Exception Queue Worker's duplicate rule. */
  duplicateOfLineId: Id | null;
  /** The agent's stored decision on this line. */
  agentDecision: "straight_through" | "escalated" | null;
  agentRunId: Id | null;
  /** AiOutput with the plain-language explanation, when one exists. */
  explanationId: Id | null;
}

export type DisputeStatus = "raised" | "with_retailer" | "responded" | "resolved" | "written_off";
export const DISPUTE_STATUSES: readonly DisputeStatus[] = ["raised", "with_retailer", "responded", "resolved", "written_off"];
export type DisputeReason = "missing_evidence" | "duplicate" | "over_claim" | "price_mismatch" | "not_in_plan";

export interface DisputeMessage {
  at: IsoDateTime;
  actor: Actor;
  body: string;
  evidenceId: Id | null;
}

export interface Dispute {
  id: Id;
  /** Exactly one of claimLineId / claimPackId is set. */
  claimId: Id | null;
  claimLineId: Id | null;
  claimPackId: Id | null;
  partnerId: Id | null;
  principalId: Id | null;
  amount: Aed;
  storeIds: Id[];
  reason: DisputeReason;
  status: DisputeStatus;
  raisedBy: Actor;
  raisedAt: IsoDateTime;
  slaDueAt: IsoDateTime;
  /** AiOutput holding the dispute letter. */
  letterId: Id | null;
  thread: DisputeMessage[];
  outcome: { recovered: Aed; accepted: Aed; writtenOff: Aed } | null;
  resolvedAt: IsoDateTime | null;
}

export interface Settlement {
  id: Id;
  claimId: Id;
  allocations: Array<{ lineId: Id; amount: Aed }>;
  amount: Aed;
  approvedBy: Actor;
  approvedAt: IsoDateTime;
  status: "approved" | "posted" | "reversed";
  /** Simulated ERP posting. */
  erpPosting: "queued" | "posted";
  creditNoteId: Id;
}

export interface CreditNote {
  id: Id;
  settlementId: Id;
  partnerId: Id;
  amount: Aed;
  issuedAt: IsoDateTime;
  language: "en+ar";
  /** Structured, e-invoice style document (never submitted to a real e-invoice system). */
  format: "e_invoice_style";
  status: "issued" | "void";
}

export type ClaimPackStatus = "draft" | "submitted" | "confirmed" | "disputed" | "paid" | "withdrawn";

/** The upstream, evidence-backed claim to a principal. */
export interface ClaimPack {
  id: Id;
  principalId: Id;
  promotionIds: Id[];
  cadence: "per_promotion" | "monthly";
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** Fixed at submission; null while a draft (the 2C engine computes the live figure). */
  amount: Aed | null;
  status: ClaimPackStatus;
  draftedBy: Actor;
  draftedAt: IsoDateTime;
  submittedAt: IsoDateTime | null;
  confirmedAt: IsoDateTime | null;
  confirmedById: Id | null;
  statementNo: string | null;
  narrativeId: Id | null;
}

export interface PaymentConfirmation {
  id: Id;
  claimPackId: Id;
  amount: Aed;
  reference: string;
  paidAt: IsoDateTime;
  proofDocumentName: string;
  recordedById: Id;
}
