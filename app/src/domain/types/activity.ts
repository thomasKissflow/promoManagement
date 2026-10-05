// The trade activity and its lines (rebase design v2 §2.2–2.4): PG Promotion becomes PG Trade Activity (the flow id is
// kept), PG Promotion Line becomes PG Activity Line. The new fields hang off the legacy records as `tradeActivity` and
// `tradeLine`, so every legacy screen and engine keeps reading `stage` / `status` unchanged: the compatibility map
// (STAGE_COMPAT, engines/stageCompat.ts) says which legacy stage and status each stage code stands for. Plain data only.
// Phase 3 (finance, deduction link, line claims, principal acceptance) fields are filled from seed slice S3 on; Phase 4
// (cancellation) fields stay empty until then.
import type { Aed, Id, IsoDateTime } from "./common";
import type {
  ActivityClass, ApprovalLevel, ApprovalPresetKey, CustomerGroup, DirectoryScope, FundCheck, OutletClass, PostingClass, PrincipalOrigin, RecoveryMethod, RuleProcess
} from "./config";
import type { PartnerTier } from "./master";
import type { PromotionStage, PromotionStatus } from "./promotion";

// ── Stage codes (design §2.4, the activity rows of the Phase 1 stage map) ──────────────────────────────────────────

/** The 41 activity stage codes in graph order. ACT.ROUTE is a marker (routing runs in the session), not a Kissflow step. */
export const ACTIVITY_STAGE_CODES = [
  "ACT.REQ", "ACT.ROUTE", "ACT.UPLOAD", "ACT.PRE", "ACT.FUNDS",
  "ACT.L1", "ACT.L1_OD", "ACT.L2", "ACT.L2_OD", "ACT.L3", "ACT.L3_OD", "ACT.L4", "ACT.L4_OD",
  "ACT.PRINCIPAL", "ACT.PRINCIPAL_RET", "ACT.APPROVED", "ACT.ACCEPT", "ACT.READY", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE",
  "ACT.FIN", "ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4", "ACT.POST_APPR", "ACT.ERP",
  "ACT.P_ACCEPT", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA", "ACT.REVIEW", "ACT.DONE",
  "ACT.CXL_FIN", "ACT.CXL_L3", "ACT.CANCELLED"
] as const;
export type ActivityStageCode = (typeof ACTIVITY_STAGE_CODES)[number];

/** Primary level stages and their overdue twins, by level. */
export const LEVEL_STAGE_CODES: Record<ApprovalLevel, { primary: ActivityStageCode; overdue: ActivityStageCode }> = {
  1: { primary: "ACT.L1", overdue: "ACT.L1_OD" },
  2: { primary: "ACT.L2", overdue: "ACT.L2_OD" },
  3: { primary: "ACT.L3", overdue: "ACT.L3_OD" },
  4: { primary: "ACT.L4", overdue: "ACT.L4_OD" }
};

/** The stages Phase 2 builds and seeds (request to execution). Later stages exist in the graph and the map. */
export const PHASE_2_STAGE_CODES: readonly ActivityStageCode[] = [
  "ACT.REQ", "ACT.UPLOAD", "ACT.PRE", "ACT.FUNDS", "ACT.L1", "ACT.L1_OD", "ACT.L2", "ACT.L2_OD", "ACT.L3", "ACT.L3_OD", "ACT.L4", "ACT.L4_OD",
  "ACT.PRINCIPAL", "ACT.PRINCIPAL_RET", "ACT.APPROVED", "ACT.ACCEPT", "ACT.READY", "ACT.HOLD", "ACT.EXEC"
];

/** The stages Phase 3 builds: proof, finance review and its arms, re-approval, posting, ERP, principal acceptance, review. */
export const PHASE_3_STAGE_CODES: readonly ActivityStageCode[] = [
  "ACT.EXEC", "ACT.EXEC_LATE", "ACT.FIN", "ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4", "ACT.POST_APPR", "ACT.ERP",
  "ACT.P_ACCEPT", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA", "ACT.REVIEW", "ACT.DONE"
];

// ── Compatibility map: stage code → the legacy stage and status unrebuilt screens and engines read ──────────────────

/**
 * For each stage code, the legacy statuses and stages it may stand for; the first of each list is the default. A
 * record that already holds an allowed legacy value keeps it (legacy "claim" vs "settle" is a finer split than one
 * Kissflow step, as it was before the rebase). The envelope, cockpit and every legacy screen therefore read exactly what
 * they read before. Phase 2 keeps finance-era items at ACT.EXEC: ACT.FIN and later are built in Phase 3.
 */
export interface StageCompat {
  statuses: readonly PromotionStatus[];
  stages: readonly PromotionStage[];
}

const DRAFTING: readonly PromotionStage[] = ["proposal", "budget", "build"];
const ALL_STAGES: readonly PromotionStage[] = ["approve", "proposal", "budget", "build", "publish", "readiness", "execute", "claim", "settle", "review", "closed"];
const LEVEL: StageCompat = { statuses: ["pending_authority"], stages: ["approve"] };
const IN_MARKET: StageCompat = { statuses: ["approved"], stages: ["execute", "claim", "settle"] };
const FINANCE: StageCompat = { statuses: ["approved"], stages: ["claim", "settle"] };
const SETTLING: StageCompat = { statuses: ["approved"], stages: ["settle"] };

export const STAGE_COMPAT: Record<ActivityStageCode, StageCompat> = {
  "ACT.REQ": { statuses: ["draft", "sent_back"], stages: DRAFTING },
  // A marker, never a resting stage: an item being routed is still a draft.
  "ACT.ROUTE": { statuses: ["draft"], stages: ["build"] },
  "ACT.UPLOAD": { statuses: ["draft"], stages: ["build", "proposal", "budget"] },
  "ACT.PRE": { statuses: ["draft"], stages: ["proposal"] },
  "ACT.FUNDS": { statuses: ["pending_funds"], stages: ["approve"] },
  "ACT.L1": LEVEL, "ACT.L1_OD": LEVEL, "ACT.L2": LEVEL, "ACT.L2_OD": LEVEL, "ACT.L3": LEVEL, "ACT.L3_OD": LEVEL, "ACT.L4": LEVEL, "ACT.L4_OD": LEVEL,
  "ACT.PRINCIPAL": LEVEL,
  // Back with the initiator to edit and resubmit, like a legacy send-back (a never-submitted legacy draft keeps "draft").
  "ACT.PRINCIPAL_RET": { statuses: ["sent_back", "draft"], stages: ["build", "proposal", "budget"] },
  "ACT.APPROVED": { statuses: ["approved"], stages: ["publish"] },
  "ACT.ACCEPT": { statuses: ["approved"], stages: ["publish"] },
  "ACT.READY": { statuses: ["approved"], stages: ["readiness"] },
  "ACT.HOLD": { statuses: ["approved"], stages: ["publish", "readiness"] },
  "ACT.EXEC": IN_MARKET, "ACT.EXEC_LATE": IN_MARKET,
  "ACT.FIN": FINANCE, "ACT.FIN_PROOF": FINANCE, "ACT.FIN_MD": FINANCE, "ACT.FIN_RET": FINANCE, "ACT.R1": FINANCE, "ACT.R2": FINANCE, "ACT.R3": FINANCE, "ACT.R4": FINANCE,
  "ACT.POST_APPR": SETTLING, "ACT.ERP": SETTLING,
  "ACT.P_ACCEPT": SETTLING, "ACT.P_DISPUTE": SETTLING, "ACT.P_DISPUTE_INIT": SETTLING, "ACT.P_DISPUTE_L3": SETTLING, "ACT.P_DISPUTE_EXTRA": SETTLING,
  "ACT.REVIEW": { statuses: ["approved"], stages: ["review"] },
  "ACT.DONE": { statuses: ["closed"], stages: ["closed"] },
  // A cancellation in approval: the activity is still live for the legacy screens.
  "ACT.CXL_FIN": { statuses: ["approved"], stages: ["execute", "publish", "readiness", "claim", "settle", "review"] },
  "ACT.CXL_L3": { statuses: ["approved"], stages: ["execute", "publish", "readiness", "claim", "settle", "review"] },
  // Ends natively Rejected (P7): the legacy screens read it as off, at whatever stage it stopped.
  "ACT.CANCELLED": { statuses: ["rejected", "withdrawn"], stages: ALL_STAGES }
};

// ── Field value sets ────────────────────────────────────────────────────────────────────────────────────────────

/** Origin: the existing list (manual, Next-Cycle Planner) plus Bulk Import and Retroactive. The legacy `origin` stays. */
export type ActivityOrigin = "manual" | "next_cycle_planner" | "bulk_import" | "retroactive";
/** Chain-level activities need the chain's settlement account; otherwise a specific account is chosen. */
export type AccountLevel = "chain" | "account";
export type PrincipalCheckpoint = "none" | "pre_plan" | "post_approval" | "both";
export type CustomerEngagement = "portal" | "notify_only";
/** Activity_Status: set from ACT.APPROVED on. */
export type ActivityStatusFlag = "confirmed_in_progress" | "on_hold_by_customer";
export type RevisionScope = "dates_only" | "amount" | "cofunding";
/** What made routing run (design §2.4 ACT.ROUTE). */
export type RoutingTrigger = "submit" | "resubmit" | "l1_scope_edit" | "principal_return" | "delegation";
/**
 * Finance_Decision values (multi-select), one to one with the PG Finance Decision list (D57). The UI offers four
 * outcomes: "Claim or co-funding change" asks which and writes claim_change, cofunding_change or both.
 */
export type FinanceDecision = "send_to_posting" | "insufficient_proof" | "master_data_correction" | "claim_change" | "cofunding_change";
/** The four outcomes the finance review desk offers (D57). */
export type FinanceOutcome = "send_to_posting" | "insufficient_proof" | "master_data_correction" | "claim_or_cofunding_change";
export type ClaimSource = "execution" | "deduction";
export type CancelPhase = "before_start" | "during" | "after_end";
export type ActivityLineType = "lump_sum" | "quantity";
export type ActivityLineStatus = "active" | "superseded" | "proposed";
export type ProofStatus = "none" | "submitted" | "verified" | "rejected";
/** A principal dispute at ACT.P_ACCEPT goes where its PG Dispute Route says (D59). */
export type DisputeRouteTo = "finance" | "initiator" | "level_3";

// ── Routing record (Routing_JSON / Routing_Hash) ───────────────────────────────────────────────────────────────

export type LevelStatus = "assigned" | "skipped" | "blocked" | "off";

/** The routing facts that cannot be recomputed later (re-verification replays them). */
export interface RoutingInputs {
  utilisationPct: number | null;
  accountTier: PartnerTier | null;
  principalWorkspace: boolean;
}

/**
 * What Routing_JSON stores and the hash covers: item scope, rule ids, row ids and persons, the routing inputs, and
 * whether funds review and the principal step run (engines/routing.ts). Funds_Review_Required and
 * Principal_Approval_Required must match the last two (review check-v2 #39: outside the hash they could be switched off).
 */
export interface RoutingSnapshot {
  itemId: Id;
  process: RuleProcess;
  preset: ApprovalPresetKey;
  scope: DirectoryScope;
  activityTypeId: Id | null;
  cofundingPct: number;
  amount: Aed;
  inputs: RoutingInputs;
  ruleIds: Id[];
  levels: Array<{ level: ApprovalLevel; status: LevelStatus; personIds: Id[]; rowIds: Id[]; escalationPersonIds: Id[] }>;
  fundsReview: boolean;
  principalStep: boolean;
}

/** The routing of record, frozen at submit and re-verified at every approval (P2: F1 + re-resolution + hash). */
export interface ActivityRouting {
  snapshot: RoutingSnapshot;
  /** Routing_Hash over the snapshot. Computed in the browser with no secret: tamper evidence only with re-resolution. */
  hash: string;
  /** Routing_Explanation, for people: one clause per level that runs. */
  explanation: string;
  /** Per level 1–4, the engine's reason (not hashed). */
  levelNotes: string[];
  /** No_Match_Levels: required levels nobody filled. */
  noMatchLevels: ApprovalLevel[];
  /** Funds review and the principal step, as the rules decided at routing (Funds_Mode / Principal_Mode). */
  fundsReview: boolean;
  principalStep: boolean;
  /** Inputs that are facts at routing time and cannot be recomputed later (re-verification replays them). */
  inputs: RoutingInputs;
  routedAt: IsoDateTime;
  trigger: RoutingTrigger;
}

/** Approvers of record for one level: Level_n_Approver / _Escalation (PG Person ids; Kissflow users via the person), the twin flag and the decision. */
export interface ActivityLevelSlot {
  level: ApprovalLevel;
  /** Resolved at submit; joint approvers when several (any one may approve). Empty = the level does not run. */
  approverIds: Id[];
  escalationIds: Id[];
  /** SLA_Breached_Ln: set by the Deadline Shepherd; the submit then enters the overdue twin (P4). */
  slaBreached: boolean;
  /** Level_n_Approved_By / _On, written by the approver's own submit. */
  approvedById: Id | null;
  approvedAt: IsoDateTime | null;
}

export interface PrincipalDecision {
  outcome: "approved" | "disputed";
  /** Required on a dispute. */
  reason: string | null;
  byId: Id;
  at: IsoDateTime;
}

// ── Phase 3 / Phase 4 groups (present, unused in Phase 2) ──────────────────────────────────────────────────────

export interface ActivityFinance {
  financeDecision: FinanceDecision[];
  financeComments: string | null;
  commentsForPrincipal: string | null;
  claimTotalGross: Aed | null;
  claimBase: Aed | null;
  claimTax: Aed | null;
  principalOrigin: PrincipalOrigin | null;
  fundCheck: FundCheck | null;
  fundAvailableAtCheck: Aed | null;
  recoveryMethod: RecoveryMethod | null;
  principalTaxCalculated: boolean | null;
  marginPct: number | null;
  postingSetId: Id | null;
  erpStatus: string | null;
  /** Set at ACT.FIN_RET: R3 runs when co-funding ≠ 100, or 100 with no principal workspace; R4 when co-funding ≠ 100. */
  reapprovalR3Required: boolean;
  reapprovalR4Required: boolean;
  /**
   * The steps open together inside "Finance rework" (T3.3): Kissflow holds one current step per parallel arm, the
   * re-approval arm moving FIN_RET → R1…R4. `stageCode` is the first of them. Empty or absent outside the block.
   */
  openArms?: ActivityStageCode[];
}

export interface ActivityDeductionLink {
  claimSource: ClaimSource;
  deductionId: Id | null;
  statementReference: string | null;
  statementAmount: Aed | null;
  deductionClaimAmount: Aed | null;
  deductionProofRef: string | null;
  deductionInvoiceNo: string | null;
  deductionContractNo: string | null;
  /** Retroactive items only. */
  unrecognisedDescription: string | null;
}

/**
 * Principal acceptance and the dispute route (ACT.ERP writes the first three; ACT.P_ACCEPT the decision; the dispute
 * steps the response). Optional on the type until the services map it (T3.3); EMPTY_ACCEPTANCE is the blank group.
 */
export interface ActivityAcceptance {
  /** Co-funding > 0 and the principal has workspace access. */
  required: boolean;
  /** Level 3 of record, else the cancel-style chain (design §2.4); empty when the chain yields nobody (the route goes to Finance). */
  disputeApproverIds: Id[];
  /** Level 4 of record, else the same chain. */
  disputeExtraApproverIds: Id[];
  outcome: "accepted" | "disputed" | null;
  /** PG Dispute Reason list key; required on a dispute. */
  disputeReason: string | null;
  disputeRouteTo: DisputeRouteTo | null;
  requiresExtraApproval: boolean;
  disputeSlaDays: number | null;
  /** "Dispute settled" text from the dispute step. */
  disputeResponse: string | null;
  decidedById: Id | null;
  decidedAt: IsoDateTime | null;
}

export interface ActivityCancellation {
  activityCancelled: boolean;
  cancellationReason: string | null;
  cancelRequestId: Id | null;
  cancelRaisedById: Id | null;
  cancelRaisedAt: IsoDateTime | null;
  cancelPhase: CancelPhase | null;
  cancelApproverIds: Id[];
  cancelFinalActorId: Id | null;
}

// ── The trade activity ─────────────────────────────────────────────────────────────────────────────────────────

/** The PG Trade Activity fields on top of the legacy promotion (design §2.2). */
export interface TradeActivityFields {
  // Scope (Customer_Account is the legacy partnerId, Principal the legacy principalId)
  legalEntityId: Id;
  salesUnitId: Id;
  accountLevel: AccountLevel;
  /** Copied from the account so routing can use them. */
  customerGroup: CustomerGroup | null;
  outletClass: OutletClass | null;
  customerChain: string | null;
  /** Text copy: a chain-level activity needs the chain's settlement account. */
  settlementAccount: string | null;
  // Classification
  activityTypeId: Id;
  activityClass: ActivityClass;
  activityTypeName: string;
  postingClass: PostingClass;
  // Commercial terms (Planned_Spend is the legacy plannedSpend: sum of line amounts excluding tax)
  plannedTax: Aed;
  plannedSpendInclTax: Aed;
  /** 0–100; null = not entered yet (the bounce check flags it). */
  cofundingPct: number | null;
  /** Snapshot when the item enters finance review (Phase 3). */
  cofundingInitial: number | null;
  /** Required unless retroactive. */
  principalReference: string | null;
  /** Lifts the cap on the claim. */
  isSellOut: boolean;
  /** File name only: files stay out of Kissflow; the gate checks the reference. */
  supportingDocumentRef: string | null;
  currency: string;
  // Origin
  activityOrigin: ActivityOrigin;
  bulkBatch: string | null;
  bulkSequence: number | null;
  // Approvers of record and routing
  /** Always four slots, levels 1–4. */
  levels: ActivityLevelSlot[];
  routing: ActivityRouting | null;
  /** Directory-preferred finance people (decision 20); the Kissflow assignee stays the role queue. */
  financeReviewerIds: Id[];
  postingApproverIds: Id[];
  // Checkpoints
  principalCheckpoint: PrincipalCheckpoint;
  /** Copied at submit. */
  principalWorkspace: boolean;
  customerEngagement: CustomerEngagement;
  readinessRequired: boolean;
  reviewRequired: boolean;
  principalDecision: PrincipalDecision | null;
  // Status
  /** Text copy; the services work the stage out from the current Kissflow step through PG Stage Map. */
  stageCode: ActivityStageCode;
  /** When the current stage was entered (the approval SLA counts from here). */
  stageEnteredAt: IsoDateTime | null;
  activityStatus: ActivityStatusFlag | null;
  /** Why the customer put the activity on hold. Not the legacy `hold`, which is the Budget Guardian's hold on a plan. */
  holdReason: string | null;
  sendBackCount: number;
  revisionRound: number;
  revisionScope: RevisionScope | null;
  /** Set at ACT.APPROVED: the agreement (terms) was issued. */
  agreementIssued: boolean;
  /** End date + proof.graceDays, set on entry to execution (Phase 3). */
  proofDueAt: IsoDateTime | null;
  /** Proof_Overdue: the Deadline Shepherd moved the activity into ACT.EXEC_LATE (T3.3). The flag stays once set. */
  proofOverdue?: boolean;
  /** Review closed at ACT.REVIEW (T3.3): when and by whom (Reviewed_On; the scorecard's own date wins when it is final). */
  reviewClosedAt?: IsoDateTime | null;
  reviewClosedById?: Id | null;
  // Phase 3 and 4
  finance: ActivityFinance;
  deduction: ActivityDeductionLink;
  cancellation: ActivityCancellation;
  /** Phase 3: principal acceptance and the dispute route (optional until the services map it). */
  acceptance?: ActivityAcceptance;
}

/** PG Activity Line fields on top of the legacy line (design §2.3). Planned quantity and rate stay for quantity lines. */
export interface ActivityLineClaim {
  customerInvoiceNo: string | null;
  contractNo: string | null;
  claimAmountGross: Aed | null;
  /** Gross ÷ (1 + line rate). */
  claimBase: Aed | null;
  claimTax: Aed | null;
  proofRef: string | null;
  proofStatus: ProofStatus | null;
  /** When the proof was captured or issued; before the activity start is an anomaly. */
  proofAt: IsoDateTime | null;
  /** The customer invoice date; before the activity start is an anomaly. */
  invoiceDate: IsoDateTime | null;
}

export interface ActivityLineFields {
  /** Must belong to the header principal and not be delisted. */
  brandId: Id;
  /** Category level under the brand's parent. */
  subCategoryId: Id | null;
  lineType: ActivityLineType;
  /** Excluding tax; equals the legacy plannedSpend. Optional only for sell-out activities. */
  contributionAmount: Aed | null;
  /** Class code (PG Tax Class): the line's own, else the SKU's for the entity country, else the brand default. */
  taxClass: string;
  taxRatePct: number;
  taxAmount: Aed;
  amountInclTax: Aed;
  lineKpi: string;
  description: string | null;
  lineStatus: ActivityLineStatus;
  /** Today's Plan_Change field, relabelled. */
  changeRequestId: Id | null;
  /** Phase 3. */
  claim: ActivityLineClaim;
}

export const ACTIVITY_LABELS = {
  origin: { manual: "Manual", next_cycle_planner: "Next-Cycle Planner", bulk_import: "Bulk Import", retroactive: "Retroactive" } satisfies Record<ActivityOrigin, string>,
  accountLevel: { chain: "Chain", account: "Account" } satisfies Record<AccountLevel, string>,
  principalCheckpoint: { none: "None", pre_plan: "Pre-plan", post_approval: "Post-approval", both: "Both" } satisfies Record<PrincipalCheckpoint, string>,
  customerEngagement: { portal: "Portal", notify_only: "Notify only" } satisfies Record<CustomerEngagement, string>,
  activityStatus: { confirmed_in_progress: "Confirmed In Progress", on_hold_by_customer: "On Hold By Customer" } satisfies Record<ActivityStatusFlag, string>,
  revisionScope: { dates_only: "Dates only", amount: "Amount", cofunding: "Co-funding" } satisfies Record<RevisionScope, string>,
  financeDecision: {
    send_to_posting: "Send to posting", insufficient_proof: "Insufficient proof", master_data_correction: "Master data correction", claim_change: "Claim change", cofunding_change: "Co-funding change"
  } satisfies Record<FinanceDecision, string>,
  financeOutcome: {
    send_to_posting: "Send to posting", insufficient_proof: "Insufficient proof", master_data_correction: "Master data correction", claim_or_cofunding_change: "Claim or co-funding change"
  } satisfies Record<FinanceOutcome, string>,
  disputeRouteTo: { finance: "Finance", initiator: "Initiator", level_3: "Level 3" } satisfies Record<DisputeRouteTo, string>,
  claimSource: { execution: "Execution", deduction: "Deduction" } satisfies Record<ClaimSource, string>,
  cancelPhase: { before_start: "Before start", during: "During", after_end: "After end" } satisfies Record<CancelPhase, string>,
  lineType: { lump_sum: "Lump-sum", quantity: "Quantity" } satisfies Record<ActivityLineType, string>,
  lineStatus: { active: "Active", superseded: "Superseded", proposed: "Proposed" } satisfies Record<ActivityLineStatus, string>,
  proofStatus: { none: "None", submitted: "Submitted", verified: "Verified", rejected: "Rejected" } satisfies Record<ProofStatus, string>
} as const;

/** Which Finance_Decision values each outcome writes ("Claim or co-funding change" writes one or both of its two). */
export const FINANCE_OUTCOME_DECISIONS: Readonly<Record<FinanceOutcome, readonly FinanceDecision[]>> = {
  send_to_posting: ["send_to_posting"],
  insufficient_proof: ["insufficient_proof"],
  master_data_correction: ["master_data_correction"],
  claim_or_cofunding_change: ["claim_change", "cofunding_change"]
};

/** D57: the Kissflow list values behind the app values (one map for forward and inverse; P9 checks before writing). */
export const ACTIVITY_LIST_VALUES = {
  financeDecision: { send_to_posting: "Send to posting", insufficient_proof: "Insufficient proof", master_data_correction: "Master data correction", claim_change: "Claim change", cofunding_change: "Co-funding change" } satisfies Record<FinanceDecision, string>,
  proofStatus: { none: "Pending", submitted: "Attached", verified: "Accepted", rejected: "Insufficient" } satisfies Record<ProofStatus, string>,
  disputeRouteTo: { finance: "Finance", initiator: "Initiator", level_3: "Level 3" } satisfies Record<DisputeRouteTo, string>
} as const;

/** Empty Phase 3 / Phase 4 groups for a new activity (copy them; never share the objects). */
export const EMPTY_ACTIVITY_FINANCE: Readonly<ActivityFinance> = {
  financeDecision: [], financeComments: null, commentsForPrincipal: null, claimTotalGross: null, claimBase: null, claimTax: null, principalOrigin: null, fundCheck: null,
  fundAvailableAtCheck: null, recoveryMethod: null, principalTaxCalculated: null, marginPct: null, postingSetId: null, erpStatus: null, reapprovalR3Required: false,
  reapprovalR4Required: false
};
export const EMPTY_DEDUCTION_LINK: Readonly<ActivityDeductionLink> = {
  claimSource: "execution", deductionId: null, statementReference: null, statementAmount: null, deductionClaimAmount: null, deductionProofRef: null, deductionInvoiceNo: null,
  deductionContractNo: null, unrecognisedDescription: null
};
export const EMPTY_CANCELLATION: Readonly<ActivityCancellation> = {
  activityCancelled: false, cancellationReason: null, cancelRequestId: null, cancelRaisedById: null, cancelRaisedAt: null, cancelPhase: null, cancelApproverIds: [], cancelFinalActorId: null
};
export const EMPTY_LINE_CLAIM: Readonly<ActivityLineClaim> = {
  customerInvoiceNo: null, contractNo: null, claimAmountGross: null, claimBase: null, claimTax: null, proofRef: null, proofStatus: null, proofAt: null, invoiceDate: null
};
export const EMPTY_ACCEPTANCE: Readonly<ActivityAcceptance> = {
  required: false, disputeApproverIds: [], disputeExtraApproverIds: [], outcome: null, disputeReason: null, disputeRouteTo: null, requiresExtraApproval: false, disputeSlaDays: null,
  disputeResponse: null, decidedById: null, decidedAt: null
};
