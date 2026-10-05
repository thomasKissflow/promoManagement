// PG Settlement becomes PG Posting Set, with the new PG Posting Line (rebase design v2 §2.10, §3.5, D54, D67). The
// posting set fields hang off the legacy settlement as `postingSet`; its lines (one per document, at most four) travel
// with it here and become PG Posting Line rows in Kissflow. Every ERP number is simulated and labelled so. The legacy
// settlement status and credit note stay what the unrebuilt screens read until T3.4 rebuilds them (D62). Plain data only.
import type { Aed, Id, IsoDateTime } from "./common";
import type { FundCheck, RecoveryMethod } from "./config";

/** Park_Status. A reversed set is never posted; a posted set is never cancelled (D36, D67). */
export type ParkStatus = "not_parked" | "parked" | "posted" | "reversed" | "failed";
export type PostingSource = "activity" | "rebate_settlement";
/** The PG Posting Line Document list; the same keys as the posting engine's documents. */
export type PostingDocument = "customer_credit_note" | "principal_debit_note" | "principal_fund_draw" | "distributor_share" | "margin_adjustment";

/** One PG Posting Line: one document of the split. */
export interface PostingLine {
  id: Id;
  postingSetId: Id;
  document: PostingDocument;
  docType: string | null;
  postingKey: string | null;
  taxCode: string | null;
  taxCalculated: boolean;
  /** Settlement account (customer), fund account (fund draw), GL account, or null for the principal's supplier account. */
  account: string | null;
  amountBase: Aed;
  taxAmount: Aed;
  amountGross: Aed;
  /** Optional: the posting split is per document, not per activity line. */
  activityLineId: Id | null;
  /** Simulated ERP document number; the customer credit note keeps the CN sequence. */
  erpDocNo: string | null;
  status: ParkStatus;
}

/** The PG Posting Set fields on top of the legacy settlement (allocations stay the settled deduction lines of the round). */
export interface PostingSetFields {
  source: PostingSource;
  activityId: Id;
  /** One round per finance-review pass; pre-rebase rounds are numbered by approval date (D54). */
  round: number;
  /** Same round, next attempt after a send-back reversed the parked set (D67). */
  attempt: number;
  legalEntityId: Id;
  currency: string;
  /** The round's customer side: Σ settled gross, base and tax over the lines at their own rates. */
  totalGross: Aed;
  totalBase: Aed;
  totalTax: Aed;
  recoveryMethod: RecoveryMethod | null;
  fundCheck: FundCheck;
  parkStatus: ParkStatus;
  /** "CN-… · SIM-…": simulated ERP numbers, comma-free, in document order. */
  erpDocNumbers: string | null;
  /** Posted or reversed before the rebase (D54, D64): labelled "pre-rebase". */
  preRebase: boolean;
  /** `<activity>:R<round>:A<attempt>:<op>` (D67); a repeat with the same key writes nothing. */
  idempotencyKey: string;
  parkedAt: IsoDateTime | null;
  postedAt: IsoDateTime | null;
  /** The human Commercial Finance approver (posting approval stays human, D29); null for pre-rebase rounds. */
  postedById: Id | null;
  reversed: boolean;
  reversalReason: string | null;
  reversedAt: IsoDateTime | null;
  lines: PostingLine[];
}

export const POSTING_LABELS = {
  parkStatus: { not_parked: "Not parked", parked: "Parked", posted: "Posted", reversed: "Reversed", failed: "Failed" } satisfies Record<ParkStatus, string>,
  source: { activity: "Activity", rebate_settlement: "Rebate settlement" } satisfies Record<PostingSource, string>,
  document: {
    customer_credit_note: "Customer credit note", principal_debit_note: "Principal debit note", principal_fund_draw: "Fund draw", distributor_share: "Distributor share",
    margin_adjustment: "Margin adjustment"
  } satisfies Record<PostingDocument, string>
} as const;
