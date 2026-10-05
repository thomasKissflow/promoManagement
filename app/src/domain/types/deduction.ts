// PG Claim becomes PG Deduction (rebase design v2 §2.7, D53, D58): the deduction fields hang off the legacy claim as
// `deduction`, and the match fields off the legacy claim line as `match`, the same way the trade activity hangs off the
// legacy promotion. Legacy claim and line amounts stay what the unrebuilt screens read until T3.4 rebuilds them (D62).
// Plain data only.
import type { Actor, Aed, Id, IsoDateTime } from "./common";

/** The deduction rows of the stage map. DED.CLASSIFY is computed, not a Kissflow step. */
export const DEDUCTION_STAGE_CODES = ["DED.INTAKE", "DED.MATCH", "DED.UNIT_CLAIM", "DED.CLASSIFY", "DED.CLOSE", "DED.WRITEOFF", "DED.DONE"] as const;
export type DeductionStageCode = (typeof DEDUCTION_STAGE_CODES)[number];

/** Intake channel (Origin): statement deduction, the Retail Partner's portal claim (D36), email, manual, and WhatsApp kept for the seed. */
export type DeductionChannel = "statement" | "portal_claim" | "email" | "manual" | "whatsapp";
/** D58: Phase 3 writes matched / partially matched / unmatched; the claim-loop values are Phase 4 list values, unused. */
export type DeductionClassification = "matched" | "partially_matched" | "unmatched" | "partially_claimed" | "unclaimed";
export const PHASE_3_CLASSIFICATIONS: readonly DeductionClassification[] = ["matched", "partially_matched", "unmatched"];
/** Close outcome per remainder: Phase 3 uses Dispute only (Charge-back and Write-off are Phase 4). */
export type DeductionCloseOutcome = "dispute" | "charge_back" | "write_off";
/** Line status after matching (D58): a line matched to activity lines, a repeat of an earlier line, or no candidate. */
export type MatchStatus = "matched" | "duplicate" | "unmatched";

/** PG Claim Document: the document a deduction was read from, linked to it (design §2.10). */
export interface ClaimDocumentFields {
  id: Id;
  channel: DeductionChannel;
  documentName: string;
  receivedAt: IsoDateTime;
  uploadedBy: Actor;
}

/** The PG Deduction fields on top of the legacy claim (Customer_Account is the legacy partnerId, Principal the principalId). */
export interface DeductionFields {
  stageCode: DeductionStageCode;
  stageEnteredAt: IsoDateTime | null;
  channel: DeductionChannel;
  /** A plain note on the channel, e.g. "Excel attachment" (simulated channels say so in the UI). */
  channelNote: string | null;
  settlementAccount: string | null;
  statementReference: string;
  statementAmount: Aed;
  statementDate: IsoDateTime;
  description: string | null;
  /** Phase 4 (claimers); present, not written in Phase 3. */
  suspectedSalesUnitIds: Id[];
  claimDocument: ClaimDocumentFields;
  supportingDocumentRef: string | null;
  /** Non-duplicate lines with a matched activity line. */
  matchedAmount: Aed;
  duplicateAmount: Aed;
  unmatchedAmount: Aed;
  /** Phase 4 claim loop; 0 in Phase 3. */
  claimedAmount: Aed;
  claimerIds: Id[];
  forceSubmitted: boolean;
  claimRoute: string | null;
  /** Set by DED.CLASSIFY; null while the deduction is still at intake or matching. */
  classification: DeductionClassification | null;
  closeOutcome: DeductionCloseOutcome | null;
  /** Activities the link was applied to (D63: one deduction may feed several rounds of one activity). */
  linkedActivityIds: Id[];
  linkedAt: IsoDateTime | null;
  /** The Exception Queue Worker's proposal: it proposes links and never applies them (D55). */
  proposedActivityId: Id | null;
  /** Decided before the rebase (D64): the UI labels its finance history "pre-rebase". */
  preRebase: boolean;
  /**
   * Link_Status (T3.3, D30): "proposed" by the Exception Queue Worker or recorded by an analyst who does not hold the
   * activity's step (the M2 hand-off: the assignee's next action applies it), "applied" once the activity carries the
   * deduction, "blocked" when the link was refused. Absent: never linked or proposed.
   */
  linkStatus?: "proposed" | "applied" | "blocked";
  /** Who recorded the link or the M2 request (Linked_By_Name), and the note on it (Match_Note). */
  linkedById?: Id | null;
  matchNote?: string | null;
  /** The M2 hand-off (D30): an analyst recorded the link but does not hold the activity's step; its assignee applies it. */
  pendingLink?: { activityId: Id; requestedById: Id; requestedAt: IsoDateTime } | null;
  /** Close_Note and Closed_At (DED.CLOSE, or Matching → Completed when nothing remains). */
  closeNote?: string | null;
  closedAt?: IsoDateTime | null;
}

/** The match fields on a deduction line (PG Claim Line additions, T3.1-05). Invoice no. is the retailer's line reference. */
export interface ClaimLineMatchFields {
  matchStatus: MatchStatus;
  matchReason: string;
  duplicateOfLineId: Id | null;
  invoiceNo: string;
  brandId: Id | null;
  /** Who recorded the line decision (the Settler clears lines overnight, D55) and when; null while undecided. */
  decidedBy: Actor | null;
  decidedAt: IsoDateTime | null;
}

export const DEDUCTION_LABELS = {
  stage: {
    "DED.INTAKE": "Intake", "DED.MATCH": "Matching", "DED.UNIT_CLAIM": "Sales unit review and claim", "DED.CLASSIFY": "Classified", "DED.CLOSE": "Close the remainder",
    "DED.WRITEOFF": "Write-off approval", "DED.DONE": "Closed"
  } satisfies Record<DeductionStageCode, string>,
  channel: { statement: "Statement deduction", portal_claim: "Portal claim", email: "Email (simulated)", manual: "Manual", whatsapp: "WhatsApp (simulated)" } satisfies Record<DeductionChannel, string>,
  classification: { matched: "Matched", partially_matched: "Partially matched", unmatched: "Unmatched", partially_claimed: "Partially claimed", unclaimed: "Unclaimed" } satisfies Record<DeductionClassification, string>,
  closeOutcome: { dispute: "Dispute", charge_back: "Charge-back", write_off: "Write-off" } satisfies Record<DeductionCloseOutcome, string>,
  matchStatus: { matched: "Matched", duplicate: "Duplicate", unmatched: "Unmatched" } satisfies Record<MatchStatus, string>
} as const;

/**
 * The Kissflow list values behind the app values (P9: services check every value against the list before writing).
 * The UI labels above may say "(simulated)"; the list values never do.
 */
export const DEDUCTION_LIST_VALUES = {
  channel: { statement: "Statement deduction", portal_claim: "Portal claim", email: "Email", manual: "Manual", whatsapp: "WhatsApp" } satisfies Record<DeductionChannel, string>,
  /**
   * PG Claim Document Intake_Channel (PG Intake Channel, append-only: "Statement" and "Portal claim" added in Phase 3). Its
   * live values for the simulated channels stay "Email (simulated)" and "WhatsApp (simulated)" (D72).
   */
  documentChannel: { statement: "Statement", portal_claim: "Portal claim", email: "Email (simulated)", manual: "Manual", whatsapp: "WhatsApp (simulated)" } satisfies Record<DeductionChannel, string>,
  classification: DEDUCTION_LABELS.classification,
  closeOutcome: DEDUCTION_LABELS.closeOutcome,
  matchStatus: DEDUCTION_LABELS.matchStatus
} as const;
