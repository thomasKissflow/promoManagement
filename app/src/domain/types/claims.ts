import type { Actor, Aed, Id, IsoDateTime, RoleKey } from "./common";
import type { DisputeRouteReason } from "./config";
import type { ClaimLineMatchFields, DeductionFields } from "./deduction";
import type { ClaimFormat } from "./master";
import type { PostingSetFields } from "./posting";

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
  /** PG Deduction (rebase Phase 3, D53): present on every seeded claim from slice S3. */
  deduction?: DeductionFields;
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
  /** Match status, invoice no., brand and the line decision of record (rebase Phase 3, D55, D58). */
  match?: ClaimLineMatchFields;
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
  /** The PG Dispute Route behind it (rebase Phase 3, D59). */
  route?: DisputeRouting;
}

/**
 * A dispute's route, copied from PG Dispute Route (D59). A customer dispute shows the route's owner and SLA while the
 * Claims Analyst stays the coordinator who resolves; a principal dispute follows the route on the activity graph.
 */
export interface DisputeRouting {
  routeId: Id;
  reason: DisputeRouteReason;
  routeTo: "finance" | "initiator" | "level_3";
  requiresExtraApproval: boolean;
  category: "finance" | "non_finance" | "other";
  slaDays: number;
  /** The persons who own it; empty for a role queue. */
  ownerIds: Id[];
  /** The role queue when no person owns it (Finance → Commercial Finance). */
  ownerRole: RoleKey | null;
  /** Plain sentence: who owns it and why (e.g. "Level 3 for the scope (no level 3 of record)"). */
  ownerNote: string;
}

export interface Settlement {
  id: Id;
  /** The deduction the round settles; null for a round claimed through execution only (no deduction, T3.3). */
  claimId: Id | null;
  allocations: Array<{ lineId: Id; amount: Aed }>;
  amount: Aed;
  approvedBy: Actor;
  approvedAt: IsoDateTime;
  status: "approved" | "posted" | "reversed";
  /** Simulated ERP posting. */
  erpPosting: "queued" | "posted";
  creditNoteId: Id;
  /** PG Posting Set (rebase Phase 3, D54, D67): round, park status, the documents and simulated ERP numbers. */
  postingSet?: PostingSetFields;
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
