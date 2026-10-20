// The services seam (spec §3). Screens (2D/2E) and agents (2F) read and write ONLY through these interfaces.
// The demo implementation (services/demo) and the Kissflow implementation (Phase 6) both satisfy them.
import type {
  Actor, AgentKey, AgentPolicy, AgentRun, AiOutput, AiOutputKind, ActivityEntry, AuthorityRule, Brand, Category, CheckState, Claim, ClaimLine, ClaimPack,
  ClaimPackStatus, CollectionKey, CreditNote, Dispute, DisputeReason, DisputeStatus, EnvelopeRequest, EnvelopeRequestStatus, ErpInvoice, Evidence,
  EvidenceCheck, Mechanic, MatchResult, NextCycleRecommendation, PaymentConfirmation, Person, Policy, Principal, Promotion, PromotionLine,
  PromotionStage, PromotionStatus, RecordRef, RetailPartner, RoleKey, Scorecard, SeasonalWindow, SellOutWeek, Settlement, Sku, Store,
  StoreReadiness, StoreVisit, SupportEnvelope, TradeBudget, TradeTerms, UndoKind, VisitUpdate, ConfigCollectionKey, ConfigRow, ConfigWorld,
  NotificationLogEntry, PolicyKey, PolicySetting, PolicyValues, ActivityStageCode, ActivityStatusFlag, TradeActivity, AccountLevel, ActivityOrigin, ActivityLineType,
  DeductionChannel, DisputeRouteReason, FinanceDecision, MatchStatus, SpineStage, ChangeRequest, ChangeType, DeductionClaimKind, ProposedLineChange,
  Agreement, AgreementElement, AgreementKind, AgreementAccountLevel, CalcType, FundedBy, RebateAccrual, RebateBase, RebateFrequency, RebateSettlement, VatBasis
} from "@/domain/types";
import type { PlanStanding } from "@/domain/engines";

export type ServiceErrorCode = "not_found" | "invalid_state" | "invalid_input";

/** Every refused write throws this, with a message a screen can show as-is. */
export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode, message: string) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
  }
}

/**
 * The agent undo kinds that agents.undo() can compensate (2F shows Undo only for these). "discard_draft" works on a
 * promotion or a claim pack; "release_hold" lifts the Budget Guardian's hold on a plan (2F). Any other kind is refused
 * with "This action has no automatic undo yet." and changes nothing.
 */
export const SUPPORTED_UNDO_KINDS: ReadonlySet<UndoKind> = new Set<UndoKind>(["void_claim", "reopen_line", "reverse_settlement", "discard_draft", "release_hold"]);

/** Stock readiness (BR12): the retail partner confirms store quantities until 18:00 Dubai on this day after accepting the terms. */
export const READINESS_WINDOW_DAYS: number = 3;

export interface ServicesChange {
  collections: CollectionKey[];
}
export type ServicesListener = (change: ServicesChange) => void;
export type Unsubscribe = () => void;

/** Limits a summary to one external party's records (principal or retail partner views). */
export interface SummaryScope {
  principalId?: string;
  partnerId?: string;
}

/** Counts for landings and /dev/data. Money maths (envelope %, confidence, ROI) comes from the 2C engines, not from here. */
export interface WorldSummary {
  nowIso: string;
  counts: Record<CollectionKey, number>;
  /** Activities by PG Stage Map spine stage (D62); cancelled and retired ones are at none. */
  promotionsByStage: Record<SpineStage, number>;
  /** Activities by standing, from the stage code (engines/stagePredicates.ts planStanding). */
  promotionsByStatus: Record<PlanStanding, number>;
  openClaims: number;
  claimLinesAwaitingDecision: number;
  exceptions: number;
  openDisputes: number;
  disputesPastSla: number;
  settlementsQueuedForErp: number;
  claimPacksDraft: number;
  claimPacksAwaitingPrincipal: number;
  termsAwaitingPartner: number;
  readinessAwaitingPartner: number;
  visitsToday: number;
  envelopeRequestsPending: number;
  agentRunsLast24h: number;
  escalationsLast24h: number;
}

// ── Inputs ─────────────────────────────────────────────────────────────────────
export type LineInput = Pick<PromotionLine, "mechanicId" | "skuId" | "storeId" | "plannedQty" | "unitRate" | "targetQty" | "note"> & {
  /** A trade activity's line type, stated (design §2.3, D32). Left out: derived (no SKU, no store and quantity 1 is lump-sum). */
  lineType?: ActivityLineType;
  /** A tax class code of the legal entity's country overriding the SKU, brand and entity default (design §2.3). Left out or null: derived. */
  taxClass?: string | null;
};

export interface DraftInput {
  name: string;
  brandId: string;
  partnerId: string;
  envelopeId: string;
  ownerId: string;
  start: string;
  end: string;
  seasonalWindowId: string | null;
  objective: string;
  successMetric: string;
  /** Defaults to every store of the partner. */
  storeIds?: string[];
  lines: LineInput[];
  origin?: Promotion["origin"];
  sourceRecommendationId?: string | null;
  /**
   * The trade-activity fields the draft names (rebase Phase 2): every new draft is a trade activity at ACT.REQ; what is
   * left out is derived from the account, the principal and the lines (the activity type from the first line's mechanic).
   */
  activity?: ActivityOptions;
}

/** The activity fields a draft or an edit may set (the rest are derived or written by routing). */
export interface ActivityOptions {
  activityTypeId?: string;
  legalEntityId?: string;
  salesUnitId?: string;
  accountLevel?: AccountLevel;
  /** 0–100, or null for not entered yet. */
  cofundingPct?: number | null;
  principalReference?: string | null;
  supportingDocumentRef?: string | null;
  isSellOut?: boolean;
  activityOrigin?: ActivityOrigin;
}

export type DraftPatch = Partial<Pick<Promotion, "name" | "start" | "end" | "objective" | "successMetric" | "partnerCommitment" | "storeIds" | "seasonalWindowId" | "envelopeId">> & {
  /** Replaces every line, built from the LineInput fields only: ids restart at L1; plannedSpend and mechanicIds are recomputed. */
  lines?: LineInput[];
  /** Records the three-party agreement. */
  agreeProposal?: boolean;
  /** With agreeProposal: the day the three parties agreed (a date input through dubaiDayStart); defaults to now, never later. */
  agreedAt?: string;
};

export type EnvelopeRequestInput = Pick<EnvelopeRequest, "kind" | "principalId" | "envelopeId" | "name" | "amount" | "brandIds" | "periodStart" | "periodEnd" | "objective" | "requestedById">;

/** A visit to plan (2E, Act 9; the Evidence Chaser's re-plan in 2F): one open visit per promotion and store at a time. */
export interface VisitInput {
  promotionId: string;
  storeId: string;
  merchandiserId: string;
  scheduledFor: string;
  /** Defaults to the standard display checklist (display built, price tags checked, photo captured). */
  checklist?: StoreVisit["checklist"];
  note?: string | null;
}

/** An execution update from the field; `issue` also raises an exception on that check (F12 `log_execution_update` + `raise_issue`). */
export interface VisitUpdateInput {
  byPersonId: string;
  text: string;
  channel?: VisitUpdate["channel"];
  issue: VisitUpdate["issue"];
}

export type EvidenceInput = Pick<Evidence, "visitId" | "promotionId" | "storeId" | "capturedBy" | "lat" | "lng" | "geofence" | "photo" | "verdicts" | "source" | "aiConfidence"> & { capturedAt?: string };

export interface IngestInput {
  /** The document number becomes the claim id, e.g. "DN-PG-2291". */
  documentNumber: string;
  partnerId: string;
  principalId: string;
  promotionId: string | null;
  format: Claim["format"];
  language: Claim["language"];
  channel: Claim["channel"];
  sourceDocumentName: string;
  documentTotal: number;
  intakeConfidence: number | null;
  intakeSource: Claim["intakeSource"];
  lines: Array<Pick<ClaimLine, "promotionLineIds" | "mechanicId" | "skuId" | "storeIds" | "description" | "retailerRef" | "periodStart" | "periodEnd" | "claimedQty" | "claimedAmount">>;
}

export interface DecideLineInput {
  lineId: string;
  action: "accept" | "dispute" | "write_off";
  /** Must be positive and at most the line's undecided amount. */
  amount: number;
  by: Actor;
  note?: string | null;
  /** Required for action "dispute": creates the dispute card. */
  dispute?: { reason: DisputeReason; storeIds?: string[]; slaDays: number; letterId?: string | null };
}

// ── Phase 3 inputs (rebase T3.3) ──────────────────────────────────────────────────
/** One activity line's claim (PG Activity Line, Line Claim section): base and tax follow from the gross at the line's rate. */
export interface LineClaimInput {
  lineId: string;
  customerInvoiceNo?: string | null;
  contractNo?: string | null;
  /** Gross claim incl. tax; 0 clears the line's claim. */
  claimAmountGross: number;
  proofRef?: string | null;
  /** Canonical Dubai instants (proof captured / customer invoice date). */
  proofAt?: string | null;
  invoiceDate?: string | null;
}

/** A deduction read from a statement, a portal claim, email (simulated), WhatsApp (simulated) or by hand (design §2.7 Intake, D36). */
export interface DeductionIntakeInput {
  /** The document number becomes the deduction id, e.g. "DN-PG-2291". */
  documentNumber: string;
  channel: DeductionChannel;
  /** The customer account; may be left out when the settlement account names it (the intake gate needs one of the two). */
  partnerId?: string | null;
  settlementAccount?: string | null;
  principalId: string;
  statementReference?: string | null;
  statementAmount: number;
  statementDate?: string | null;
  description?: string | null;
  channelNote?: string | null;
  format: Claim["format"];
  language: Claim["language"];
  documentName: string;
  /** Who sent the document in: the Retail Partner for a portal claim (D36), otherwise the analyst or Claim Intake. */
  uploadedBy: Actor;
  intakeConfidence: number | null;
  /** Read by AI + rules, by rules alone, or typed by hand: shown as it is (F7, no AI label on rules). */
  intakeSource: Claim["intakeSource"];
  supportingDocumentRef?: string | null;
  lines: Array<Pick<ClaimLine, "promotionLineIds" | "mechanicId" | "skuId" | "storeIds" | "description" | "retailerRef" | "periodStart" | "periodEnd" | "claimedQty" | "claimedAmount"> & { brandId?: string | null }>;
}

/** One deduction line's match result (design §2.7 Matching, D58). */
export interface DeductionLineMatchInput {
  lineId: string;
  status: MatchStatus;
  reason: string;
  duplicateOfLineId?: string | null;
  /** The activity lines a matched line claims against (replaces the line's own when given). */
  promotionLineIds?: string[];
}

/** The route a principal dispute takes is read off PG Dispute Route by its reason (D59). */
export type PrincipalDisputeReason = DisputeRouteReason;

// ── APIs ───────────────────────────────────────────────────────────────────────
export interface MastersApi {
  principals(): Promise<Principal[]>;
  brands(): Promise<Brand[]>;
  categories(): Promise<Category[]>;
  skus(f?: { brandId?: string; principalId?: string }): Promise<Sku[]>;
  retailPartners(): Promise<RetailPartner[]>;
  stores(f?: { partnerId?: string }): Promise<Store[]>;
  mechanics(): Promise<Mechanic[]>;
  seasonalWindows(): Promise<SeasonalWindow[]>;
  authorityRules(): Promise<AuthorityRule[]>;
  policy(): Promise<Policy>;
  people(f?: { role?: RoleKey; orgId?: string }): Promise<Person[]>;
  person(id: string): Promise<Person | null>;
  /**
   * Edits the configuration-facing fields of a master (design v2 §5: Masters are editable; §3.7 principal and customer
   * account fields; person status for routing). Only the listed fields may change; list values are checked before
   * anything is stored. One activity entry. Masters are never deleted: a person who leaves is marked Left.
   */
  update<K extends EditableMasterKey>(collection: K, id: string, patch: MasterPatches[K], input: { byPersonId: string; note?: string | null }): Promise<MasterRecord<K>>;
}

/** The master fields Admin › Masters edits, per collection (names, codes and contacts stay as seeded). */
export const MASTER_EDITABLE_FIELDS = {
  principals: ["originCountry", "workspaceAccess", "supplierAccount", "fundAccount", "taxApplicable", "checkpoint", "claimPackCadence", "reportingExpectation"],
  retailPartners: ["tier", "legalEntityId", "salesUnitId", "customerGroup", "outletClass", "chainCode", "settlementAccount", "originCountry", "engagement"],
  people: ["title", "status", "contactRole"]
} as const satisfies { principals: readonly (keyof Principal)[]; retailPartners: readonly (keyof RetailPartner)[]; people: readonly (keyof Person)[] };
export interface MasterPatches {
  principals: Partial<Pick<Principal, (typeof MASTER_EDITABLE_FIELDS.principals)[number]>>;
  retailPartners: Partial<Pick<RetailPartner, (typeof MASTER_EDITABLE_FIELDS.retailPartners)[number]>>;
  people: Partial<Pick<Person, (typeof MASTER_EDITABLE_FIELDS.people)[number]>>;
}
export type EditableMasterKey = keyof MasterPatches;
export type MasterRecord<K extends EditableMasterKey> = { principals: Principal; retailPartners: RetailPartner; people: Person }[K];

export interface EnvelopesApi {
  list(f?: { principalId?: string }): Promise<SupportEnvelope[]>;
  get(id: string): Promise<SupportEnvelope | null>;
  budgets(f?: { principalId?: string }): Promise<TradeBudget[]>;
  requests(f?: { principalId?: string; status?: EnvelopeRequestStatus[] }): Promise<EnvelopeRequest[]>;
  createRequest(input: EnvelopeRequestInput, by: Actor): Promise<EnvelopeRequest>;
  submitRequest(id: string, by: Actor): Promise<EnvelopeRequest>;
  /** Principal decision. Approving "new" creates the envelope; approving "top_up" raises its cap. */
  decideRequest(id: string, input: { decision: "approved" | "rejected"; byPersonId: string; note?: string | null }): Promise<EnvelopeRequest>;
}

export interface PromotionFilter {
  ids?: string[];
  stage?: PromotionStage[];
  status?: PromotionStatus[];
  principalId?: string;
  partnerId?: string;
  envelopeId?: string;
  ownerId?: string;
}

export interface PromotionsApi {
  list(f?: PromotionFilter): Promise<Promotion[]>;
  get(id: string): Promise<Promotion | null>;
  lines(promotionId: string): Promise<PromotionLine[]>;
  createDraft(input: DraftInput, by: Actor): Promise<Promotion>;
  /** In planning only (draft, sent back or returned by the principal): an approved plan is locked (BR4). */
  updateDraft(id: string, patch: DraftPatch, by: Actor): Promise<Promotion>;
  /**
   * The Budget Guardian holds a plan in progress (draft or sent back) above the envelope's hold share, or a hold is
   * released (by the Guardian when the plan is back under, or by a person). One write, one activity entry. Submit,
   * approval, send-back, rejection and every later move are the trade activity's own steps (tradeActivities.*, D62).
   */
  setHold(id: string, input: { hold: boolean; reason: string; by: Actor }): Promise<Promotion>;
}

/** Filters for trade activities (every field optional; all given must hold). */
export interface TradeActivityFilter {
  ids?: string[];
  stageCodes?: ActivityStageCode[];
  principalId?: string;
  partnerId?: string;
  ownerId?: string;
  /** Only activities whose current step this person holds (the services' "my tasks", by the assignee fields). */
  assigneeId?: string;
}

/** An edit of a trade activity: the draft fields, the lines and the activity fields. */
export type ActivityPatch = Omit<DraftPatch, "agreeProposal" | "agreedAt"> & { activity?: ActivityOptions };

/**
 * The trade activity on the Phase 2 graph (rebase design v2 §2.4–2.5, PG Trade Activity). Every write checks that the
 * actor holds the current step (the assignee fields, or the role queue in scope), moves the activity to the stage the
 * graph gives, keeps the legacy pair in step (services/legacyStage.ts, D95), writes the notices of the notification
 * rules to the outbox in the same write, and appends one activity entry. Routing runs in the acting session at submit,
 * at resubmit after a send-back or a principal return, and on a level-1 scope edit; every approval re-verifies it.
 */
export interface TradeActivitiesApi {
  list(f?: TradeActivityFilter): Promise<TradeActivity[]>;
  get(id: string): Promise<TradeActivity | null>;
  /** The open activities whose current step this person holds. */
  myTasks(personId: string): Promise<TradeActivity[]>;
  /** A new draft at ACT.REQ (the same rules as promotions.createDraft, BR1 included). */
  create(input: DraftInput, by: Actor): Promise<TradeActivity>;
  /**
   * The initiator edits at ACT.REQ, ACT.UPLOAD and ACT.PRINCIPAL_RET; the level-1 approver edits as co-author at ACT.L1
   * and its twin, where a change to scope, type, co-funding or amount re-runs routing (refused when routing blocks).
   */
  update(id: string, patch: ActivityPatch, input: { byPersonId: string }): Promise<TradeActivity>;
  /** Routes and submits from ACT.REQ, ACT.UPLOAD or ACT.PRINCIPAL_RET; refused while the Budget Guardian holds it or routing blocks. */
  submit(id: string, input: { byPersonId: string }): Promise<TradeActivity>;
  /** Funds review, principal pre-agreement, or the current approval level (re-verified: routing, approver of record, segregation of duties). */
  approve(id: string, input: { byPersonId: string; note?: string | null }): Promise<TradeActivity>;
  /** Back to an earlier step the graph offers from here (design §2.4 send-back targets), with the reason. */
  sendBack(id: string, input: { byPersonId: string; note: string; to: ActivityStageCode }): Promise<TradeActivity>;
  /**
   * The Deadline Shepherd (or a person) moves a level past its approval SLA into its overdue twin (P4: SLA_Breached_Ln
   * = Yes, then submit). `early` lets an administrator escalate before the deadline (a person only, never an agent).
   */
  escalate(id: string, input: { by: Actor; early?: boolean }): Promise<TradeActivity>;
  /** The principal approves (on to Approved) or disputes with a reason (back to the initiator, ACT.PRINCIPAL_RET). */
  principalDecide(id: string, input: { byPersonId: string; decision: "approve" | "dispute"; reason?: string | null }): Promise<TradeActivity>;
  /**
   * At ACT.APPROVED: the agreement is issued and the activity goes on (acceptance, readiness, hold or execution).
   * `agent` names the agent that made the move in this person's session (the Deadline Shepherd's start-date confirm):
   * the activity entry is the agent's; the step is still held by the person.
   */
  confirm(id: string, input: { byPersonId: string; activityStatus?: ActivityStatusFlag; holdReason?: string | null; agent?: AgentKey }): Promise<TradeActivity>;
  /** The customer holds the activity (Activity_Status On Hold By Customer); it waits at ACT.HOLD instead of executing. */
  hold(id: string, input: { byPersonId: string; reason: string }): Promise<TradeActivity>;
  /** Lifts the customer hold; at ACT.HOLD the activity goes on to execution. */
  resume(id: string, input: { byPersonId: string }): Promise<TradeActivity>;
  /** The customer accepts at ACT.ACCEPT (optional step, portal engagement). */
  accept(id: string, input: { byPersonId: string }): Promise<TradeActivity>;
  /** Readiness confirmed at ACT.READY (optional step). */
  confirmReady(id: string, input: { byPersonId: string }): Promise<TradeActivity>;
  /**
   * The initiator pulls the activity back before approval (Withdraw is shown up to ACT.PRINCIPAL_RET). A draft that was
   * never submitted cannot be withdrawn or rejected in Kissflow: it is re-titled "[RETIRED]" instead. Nothing is deleted.
   */
  withdraw(id: string, input: { byPersonId: string; note: string }): Promise<TradeActivity>;
  /**
   * Retires an activity (P7, D31): ends it with the note "[RETIRED] …", never deleting it. Reject is hidden on business
   * steps, so before approval this is the initiator's withdraw with the note (a never-submitted draft is re-titled);
   * after approval it needs the cancellation branch, which Phase 4 builds, and is refused.
   */
  retire(id: string, input: { byPersonId: string; note?: string | null }): Promise<TradeActivity>;

  // ── Phase 3 (rebase T3.3): proof, finance review, posting, ERP, principal acceptance, review ──
  /**
   * At ACT.EXEC or ACT.EXEC_LATE the initiator (or level 1 of record) writes the line claims and the header totals; with
   * `submit` the proof gate is checked (per-line proof, the D56 cap, an invoice no.) and the activity goes to finance
   * review (EXEC_LATE is skipped while Proof_Overdue is No). Without `submit` the claims are saved where they stand.
   */
  submitProof(id: string, input: { byPersonId: string; lines: LineClaimInput[]; submit?: boolean }): Promise<TradeActivity>;
  /** The Deadline Shepherd (or a person) after Proof_Due_Date: Proof_Overdue = Yes and EXEC → EXEC_LATE (the cap still applies). */
  markProofOverdue(id: string, input: { by: Actor }): Promise<TradeActivity>;
  /**
   * The finance review decision at ACT.FIN (a multi-select of the 5 list values behind 4 outcomes, D57): the comments
   * rule, Cofunding_Initial on the first entry, the finance fields and the posting preview, then the arms (FIN_PROOF,
   * FIN_MD, FIN_RET) in parallel, or posting approval at once (the round is parked on entry, D67). The Straight-Through
   * Settler may decide Send to posting only within its limits (D29, D55).
   */
  financeDecide(id: string, input: { by: Actor; decision: FinanceDecision[]; comments?: string | null; commentsForPrincipal?: string | null }): Promise<TradeActivity>;
  /** The proof arm (ACT.FIN_PROOF): the initiator re-attaches proof per line; the arm closes (the join waits for the others). */
  reworkProof(id: string, input: { byPersonId: string; lines?: LineClaimInput[]; note?: string | null }): Promise<TradeActivity>;
  /** The master data arm (ACT.FIN_MD): the initiator or level 1 of record fixes the header (bounce checks re-run); the arm closes. */
  reworkMasterData(id: string, input: { byPersonId: string; patch?: ActivityPatch; note?: string | null }): Promise<TradeActivity>;
  /**
   * The re-approval arm's first step (ACT.FIN_RET): the initiator edits co-funding and line claims; the R3/R4 flags are
   * set (co-funding ≠ 100, or 100 with no principal workspace / co-funding ≠ 100) and the arm goes to the first
   * re-approval level of record that runs, or closes.
   */
  financeReturn(id: string, input: { byPersonId: string; cofundingPct?: number | null; lines?: LineClaimInput[]; note?: string | null }): Promise<TradeActivity>;
  /** ACT.R1–R4: the level of record re-approves (re-verified like an approval, D49); the arm goes on or closes. */
  reapprove(id: string, input: { byPersonId: string; note?: string | null }): Promise<TradeActivity>;
  /**
   * Parks the round at ACT.POST_APPR (D67): a set already parked for this round and attempt is a repeat with the same
   * key and the same simulated numbers; nothing is parked again (the write records only the repeat).
   */
  parkPosting(id: string, input: { by: Actor }): Promise<TradeActivity>;
  /**
   * Posting approval (ACT.POST_APPR, Commercial Finance, human only: an agent is refused, D29) posts the parked set to the
   * simulated ERP and moves to ACT.ERP; a repeat at ACT.ERP for the posted set returns the same numbers and posts nothing.
   */
  approvePosting(id: string, input: { by: Actor; note?: string | null }): Promise<TradeActivity>;
  /**
   * ACT.ERP completes when the simulated ERP references return (the next catch-up): ERP_Status, whether principal
   * acceptance runs, and the dispute approvers (level 3 / 4 of record, else the chain) are written; then principal
   * acceptance, review or completed. The Settler's watch may complete it.
   */
  completeErp(id: string, input: { by: Actor }): Promise<TradeActivity>;
  /** The principal accepts the proof at ACT.P_ACCEPT: on to review when required, else completed. */
  principalAccept(id: string, input: { byPersonId: string; comment?: string | null }): Promise<TradeActivity>;
  /** The principal disputes with a reason: the route (PG Dispute Route) is copied and decides the dispute step (D59). */
  principalDispute(id: string, input: { byPersonId: string; reason: PrincipalDisputeReason; note: string }): Promise<TradeActivity>;
  /** A dispute step (finance, initiator, level 3, extra approval) settles with a response; back to principal acceptance, or on to the extra approval. */
  disputeRespond(id: string, input: { byPersonId: string; response: string }): Promise<TradeActivity>;
  /** Closes the review at ACT.REVIEW (Reviewed_On, the next-cycle draft link): the activity is completed. */
  closeReview(id: string, input: { byPersonId: string; note?: string | null }): Promise<TradeActivity>;

  // ── Change requests (rebase Phase 4; design §2.6, D119–D121, D125–D126) ──
  /** Every change request (PG Change Request), oldest first, optionally for one activity. */
  changeRequests(f?: { activityId?: string }): Promise<ChangeRequest[]>;
  /**
   * Raises a Revise or a Cancel on an activity. Eligibility is checked first (a refusal gives the reasons and, for a
   * cancel, who may cancel now) and written as Eligibility_Result. A draft stays at CHG.REQ; otherwise it is submitted
   * (CHG.REQ → CHG.DONE) and, when the requester holds the activity's current step, applied in the same write (M1);
   * else it waits for the step holder (M2), whose applyChange applies it.
   */
  raiseChange(input: ChangeRequestInput): Promise<ChangeResult>;
  /** Submits a draft request (its requester): eligibility re-checked, then M1 or M2 as for raiseChange. */
  submitChange(id: string, input: { byPersonId: string }): Promise<ChangeResult>;
  /** The holder of the activity's step applies a request waiting for them (M2). */
  applyChange(id: string, input: { byPersonId: string }): Promise<ChangeResult>;
  /**
   * The cancellation approvals (ACT.CXL_FIN, ACT.CXL_L3), by the step's holder. Approve: the finance controller passes it
   * to level 3; level 3 cancels it (Cancel_Final_Actor), and the activity is rejected in the same session with the
   * reason. Reverse: the flag goes back to No and the activity returns to the step it was cancelled from.
   */
  cancelDecide(id: string, input: { byPersonId: string; decision: "approve" | "reverse"; note?: string | null }): Promise<TradeActivity>;
}

/** A Revise or a Cancel to raise (design §2.6). Revise: new dates, a sub-type of the same posting class or line changes; Cancel: the reason. */
export interface ChangeRequestInput {
  changeType: ChangeType;
  activityId: string;
  byPersonId: string;
  reason?: string | null;
  reasonToRevise?: string | null;
  newStart?: string | null;
  newEnd?: string | null;
  newSubTypeId?: string | null;
  lineChanges?: ProposedLineChange[];
  /** Keep it as a draft (CHG.REQ) instead of submitting it. */
  draft?: boolean;
}

export interface ChangeResult {
  request: ChangeRequest;
  activity: TradeActivity;
  /** M1 applied now, M2 waiting for the step holder, draft not submitted, applied (an M2 request applied by the holder). */
  mode: "M1" | "M2" | "draft" | "applied";
  note: string;
}

/** A claim at the sales unit claim (DED.UNIT_CLAIM): link an activity of the account, or propose a retroactive one (D122). */
export interface DeductionClaimInput {
  kind: DeductionClaimKind;
  amount: number;
  description: string;
  activityId?: string | null;
  principalId?: string | null;
  brandId?: string | null;
  activityTypeId?: string | null;
  cofundingPct?: number | null;
}

export interface ExecutionApi {
  terms(f?: { promotionId?: string; partnerId?: string; status?: TradeTerms["status"][] }): Promise<TradeTerms[]>;
  readiness(f?: { promotionId?: string; storeId?: string }): Promise<StoreReadiness[]>;
  /** `on` is a Dubai calendar date "YYYY-MM-DD" matched against scheduledFor. */
  visits(f?: { promotionId?: string; storeId?: string; merchandiserId?: string; status?: StoreVisit["status"][]; on?: string }): Promise<StoreVisit[]>;
  evidence(f?: { promotionId?: string; storeId?: string }): Promise<Evidence[]>;
  /** An approved promotion at publish gets one set of bilingual (EN + AR) terms, as a draft; the document is filled from the locked plan. */
  generateTerms(promotionId: string, by: Actor): Promise<TradeTerms>;
  /** Draft → sent: the terms wait on the retail partner; the promotion stays at publish until they are accepted. */
  sendTerms(id: string, by: Actor): Promise<TradeTerms>;
  /**
   * Sent → accepted: records the order to the simulated ERP and moves the promotion from publish to readiness (Scheduled).
   * The first acceptance also opens stock readiness: one row per store in scope, planned cases checked against the
   * simulated ERP's stock, confirmable until 18:00 Dubai on the third day after acceptance.
   */
  acceptTerms(id: string, input: { byPersonId: string; slotsCommitted: string }): Promise<TradeTerms>;
  /** BR12: a whole number ≥ 0, never blank. */
  confirmReadiness(id: string, input: { byPersonId: string; confirmedQty: number }): Promise<StoreReadiness>;
  recordReceipt(id: string, input: { byPersonId: string; receivedQty: number }): Promise<StoreReadiness>;
  /** A planned visit for an approved promotion, to a store in its scope, by a field merchandiser. */
  scheduleVisit(input: VisitInput, by: Actor): Promise<StoreVisit>;
  /** Completes a visit. `visitedAt` (canonical, never in the future) defaults to now; the note also goes on the activity entry. */
  recordVisit(id: string, input: { byPersonId: string; checklist: StoreVisit["checklist"]; note?: string | null; visitedAt?: string }): Promise<StoreVisit>;
  /** Appends an execution update to a visit; with `issue` it is also the exception (one write, one activity entry). */
  logUpdate(visitId: string, input: VisitUpdateInput): Promise<StoreVisit>;
  /** The Evidence Chaser's nudge (2F): pins a simulated message for the merchandiser on a planned visit (StoreVisit.nudges). */
  nudgeVisit(visitId: string, input: { agent: AgentKey; text: string }): Promise<StoreVisit>;
  addEvidence(input: EvidenceInput, by: Actor): Promise<Evidence>;
  overrideVerdict(evidenceId: string, input: { byPersonId: string; check: EvidenceCheck; state: CheckState; note: string }): Promise<Evidence>;
}

export interface PerformanceApi {
  sellOut(f: { skuIds?: string[]; partnerId?: string; from?: string; to?: string }): Promise<SellOutWeek[]>;
  erpInvoices(f?: { partnerId?: string; principalId?: string; from?: string; to?: string }): Promise<ErpInvoice[]>;
}

export interface ClaimsApi {
  list(f?: { partnerId?: string; principalId?: string; promotionId?: string; status?: Claim["status"][] }): Promise<Claim[]>;
  get(id: string): Promise<Claim | null>;
  lines(f: { claimId?: string; promotionId?: string }): Promise<ClaimLine[]>;
  matchResults(f: { claimId?: string; claimLineId?: string }): Promise<MatchResult[]>;
  /** Creates the claim and its lines from an already-extracted document (Claim Intake, F7). */
  ingestDocument(input: IngestInput, by: Actor): Promise<Claim>;
  recordMatch(input: Omit<MatchResult, "id" | "matchedAt">, by: Actor): Promise<MatchResult>;
  decideLine(input: DecideLineInput): Promise<{ line: ClaimLine; dispute: Dispute | null }>;

  // ── PG Deduction (rebase T3.3; design §2.7, D53, D58, D63, D30) ──
  /** Creates a deduction at DED.INTAKE with its lines and its PG Claim Document (the intake gate: a customer or a settlement account). */
  intakeDeduction(input: DeductionIntakeInput, by: Actor): Promise<Claim>;
  /**
   * Records the line match results (Matched / Duplicate / Unmatched), the amounts and the classification (D58), and the
   * proposed link when one activity is the clear candidate; from DED.INTAKE the deduction moves to matching.
   */
  matchDeduction(id: string, input: { by: Actor; lines: DeductionLineMatchInput[]; proposedActivityId?: string | null; note?: string | null }): Promise<Claim>;
  /**
   * Finishes matching or the claim: with a remainder (unmatched or duplicate) the deduction is closed with an outcome:
   * Dispute (a PG Dispute card per remainder line not yet disputed, routed per D59), Charge-back, or Write-off (which
   * waits for Commercial Finance's approval, DED.WRITEOFF); duplicates are always disputed; with nothing left it completes.
   */
  closeDeduction(id: string, input: { byPersonId: string; outcome?: "dispute" | "charge_back" | "write_off"; note?: string | null; letterId?: string | null; slaDays?: number }): Promise<{ claim: Claim; disputes: Dispute[] }>;
  /**
   * Links a matched deduction to an activity (D63): the activity's Deduction Link section and line claims, then its
   * current step is submitted so it lands at finance review (from Approved, On hold, Execution or Execution – proof
   * overdue; at finance review it only adds lines). Refused past finance review or when the lines were already claimed
   * through execution (decision 28). M1 when the session holds the activity's step (in the one-account demo: "applied now
   * because you are also the current assignee"); otherwise M2: the link is recorded on the deduction and the activity's
   * assignee applies it (applyLink). The Exception Queue Worker only proposes (D55).
   */
  linkDeduction(id: string, input: { by: Actor; activityId: string }): Promise<{ claim: Claim; activity: TradeActivity; mode: "M1" | "M2" | "proposed"; note: string }>;
  /** The activity's assignee applies a link an analyst recorded (the M2 hand-off, D30). */
  applyLink(id: string, input: { byPersonId: string }): Promise<{ claim: Claim; activity: TradeActivity }>;

  // ── The claim loop and close outcomes (rebase Phase 4; design §2.7 steps 3–6, D122–D123) ──
  /** From matching, an unmatched remainder goes to the sales unit claim: suspected units, the directory's claimers, Claim_Route Sales unit. */
  routeToClaim(id: string, input: { byPersonId: string; note?: string | null }): Promise<Claim>;
  /**
   * A claimer claims (one round): a link to an activity of the account is recorded for the analyst (Link_Status
   * Proposed); a retroactive claim creates the activity in the claimer's session (Origin Retroactive, Claim_Source
   * Deduction) and sends it straight to finance review. Over-claim guard: the claim stays within what is left to claim.
   * The deduction is classified (Matched / Partially claimed / Unclaimed) and goes to Close, or completes.
   */
  claimDeduction(id: string, input: { byPersonId: string; claim: DeductionClaimInput }): Promise<{ claim: Claim; activity: TradeActivity | null }>;
  /** Commercial Finance approves the write-off at DED.WRITEOFF: the deduction completes. */
  decideWriteOff(id: string, input: { byPersonId: string; note: string }): Promise<Claim>;
}

export interface DisputesApi {
  list(f?: { status?: DisputeStatus[]; partnerId?: string; principalId?: string; claimId?: string }): Promise<Dispute[]>;
  get(id: string): Promise<Dispute | null>;
  /** Board moves between open columns (raised, with retailer, responded). Closing is resolve(). */
  move(id: string, to: DisputeStatus, by: Actor): Promise<Dispute>;
  respond(id: string, input: { by: Actor; body: string; evidenceId?: string | null }): Promise<Dispute>;
  attachLetter(id: string, aiOutputId: string, by: Actor): Promise<Dispute>;
  /** recovered + accepted + writtenOff must equal the dispute amount. */
  resolve(id: string, input: { byPersonId: string; recovered: number; accepted: number; writtenOff: number; note?: string | null }): Promise<Dispute>;
}

export interface SettlementsApi {
  list(f?: { claimId?: string; partnerId?: string }): Promise<Settlement[]>;
  creditNotes(f?: { partnerId?: string; settlementId?: string }): Promise<CreditNote[]>;
  /** Settles accepted, not-yet-settled amounts; issues the credit note and queues the simulated ERP posting. */
  approve(input: { claimId: string; allocations: Array<{ lineId: string; amount: number }>; by: Actor }): Promise<{ settlement: Settlement; creditNote: CreditNote }>;
  markPosted(id: string, by: Actor): Promise<Settlement>;
  /** Only before posting (the Settler's undo). */
  reverse(id: string, by: Actor): Promise<Settlement>;
}

export interface ClaimPacksApi {
  list(f?: { principalId?: string; status?: ClaimPackStatus[] }): Promise<ClaimPack[]>;
  get(id: string): Promise<ClaimPack | null>;
  payments(f?: { claimPackId?: string }): Promise<PaymentConfirmation[]>;
  draft(input: Pick<ClaimPack, "principalId" | "promotionIds" | "cadence" | "periodStart" | "periodEnd" | "narrativeId">, by: Actor): Promise<ClaimPack>;
  /** `amount` comes from the 2C engine at submission and is fixed from then on. */
  submit(id: string, input: { byPersonId: string; amount: number }): Promise<ClaimPack>;
  confirm(id: string, input: { byPersonId: string }): Promise<ClaimPack>;
  dispute(id: string, input: { byPersonId: string; amount: number; reason: DisputeReason; body: string; slaDays: number }): Promise<Dispute>;
  recordPayment(id: string, input: { byPersonId: string; amount: number; reference: string; proofDocumentName: string }): Promise<PaymentConfirmation>;
}

export interface LearningApi {
  scorecards(f?: { promotionId?: string }): Promise<Scorecard[]>;
  recommendations(f?: { sourcePromotionId?: string }): Promise<NextCycleRecommendation[]>;
  aiOutputs(f?: { recordRef?: RecordRef; kind?: AiOutputKind }): Promise<AiOutput[]>;
  saveAiOutput(input: Omit<AiOutput, "id">, by: Actor): Promise<AiOutput>;
  finaliseScorecard(id: string, input: { byPersonId: string }): Promise<Scorecard>;
}

export interface AgentsApi {
  /** Newest first. */
  runs(f?: { agent?: AgentKey; since?: string; recordRef?: RecordRef }): Promise<AgentRun[]>;
  policies(): Promise<AgentPolicy[]>;
  /**
   * The Agent console's edit: the on/off switch and the policy's existing values (finite, zero or more). The Budget
   * Guardian's warnPct and holdPct are the envelope thresholds, so they are written to Policy.envelopeWarnPct and
   * envelopeHoldPct in the same write (one source, M3: screens read them through thresholdsFromPolicy).
   */
  /** catchUp puts the agent in (or takes it out of) the morning catch-up run, stored as the policy value catchUp (1 or 0). */
  updatePolicy(id: string, input: { byPersonId: string; enabled?: boolean; values?: Record<string, number>; catchUp?: boolean }): Promise<AgentPolicy>;
  /** Idempotent: a second run with the same idempotencyKey returns the first. */
  logRun(input: Omit<AgentRun, "id" | "undoneAt">): Promise<AgentRun>;
  /** Applies the run's compensating action and marks it undone (SUPPORTED_UNDO_KINDS); any other kind is refused. Nothing is deleted. */
  undo(runId: string, input: { byPersonId: string }): Promise<AgentRun>;
}

export interface ActivityApi {
  /** Newest first. */
  list(f?: { recordRef?: RecordRef; limit?: number }): Promise<ActivityEntry[]>;
  append(input: Omit<ActivityEntry, "id" | "at">): Promise<ActivityEntry>;
}

// ── Configuration (rebase T1.3, design v2 §3) ─────────────────────────────────
/** Configuration collections a person edits row by row. The notification outbox is written by logNotifications only. */
export type EditableConfigKey = Exclude<ConfigCollectionKey, "notificationLog" | "policySettings">;
/** Edited rows retire instead of being deleted: status Retired, Active off, or a delegation Cancelled. */
export type RetirableConfigKey = EditableConfigKey;
/** A row to save: an existing row with its id (an update), or a new row without one (the services give the id). */
export type ConfigRowInput<K extends EditableConfigKey> = Omit<ConfigRow<K>, "id"> & { id?: string };

export interface ConfigApi {
  /** Every row, retired ones included (the editors show them); `activeOnly` leaves out retired rows. */
  list<K extends ConfigCollectionKey>(collection: K, f?: { activeOnly?: boolean }): Promise<ConfigWorld[K]>;
  get<K extends ConfigCollectionKey>(collection: K, id: string): Promise<ConfigRow<K> | null>;
  /**
   * Creates a row (no id) or replaces one (its id). Validated before anything is stored: list values, required text,
   * numbers and dates, business keys unique and fixed once created, every reference resolving. One activity entry.
   */
  save<K extends EditableConfigKey>(collection: K, row: ConfigRowInput<K>, input: { byPersonId: string; note?: string | null }): Promise<ConfigRow<K>>;
  /** Retire, never delete (the row stays for history and is ignored by the engines). The note goes on the activity entry. */
  retire<K extends RetirableConfigKey>(collection: K, id: string, input: { byPersonId: string; note: string }): Promise<ConfigRow<K>>;
  /** Brings a retired row back. A cancelled delegation stays cancelled: add a new one instead. */
  restore<K extends RetirableConfigKey>(collection: K, id: string, input: { byPersonId: string; note?: string | null }): Promise<ConfigRow<K>>;
  /**
   * Sets one policy key (design v2 §3.6). Locked keys are refused. Switching routing.preset also writes the preset's
   * controls (routing.noMatch and routing.sod) in the same write, with one activity entry.
   */
  setPolicy<P extends PolicyKey>(key: P, value: PolicyValues[P], input: { byPersonId: string; note?: string | null }): Promise<PolicySetting>;
  /** Appends notices to the outbox (in-app and simulated email) in one write, with one activity entry. */
  logNotifications(entries: Array<Omit<NotificationLogEntry, "id">>, by: Actor): Promise<NotificationLogEntry[]>;
}

// ── Agreements and rebates (rebase Phase 5; design §2.8, §2.9) ──────────────────────────────────────────────────────

/** One term (or one slab band) in the agreement builder. */
export interface AgreementTermInput {
  title: string;
  elementId: string;
  calcType: CalcType;
  slabFrom: number | null;
  slabTo: number | null;
  ratePct: number | null;
  fixedAnnualAmount: number | null;
  fundedBy: FundedBy;
  sharedPrincipalPct: number | null;
  frequency: RebateFrequency;
  customerScopeNote?: string | null;
  remarks?: string | null;
}

/** One annexure row: execution detail for a term's element. */
export interface AgreementAnnexureInput {
  /** The term it details (its index in `terms`), or null. */
  termIndex: number | null;
  elementId: string;
  title: string;
  guidelines?: string | null;
  fixtureDimension?: string | null;
  numberOfDisplays?: number | null;
  numberOfFlyers?: number | null;
  duration?: string | null;
  regionBranch?: string | null;
  supplementaryRemarks?: string | null;
}

export interface AgreementInput {
  byPersonId: string;
  title: string;
  kind: AgreementKind;
  principalId: string;
  customerAccountId: string;
  accountLevel: AgreementAccountLevel;
  settlementAccount: string | null;
  salesUnitIds: string[];
  routingSalesUnitId: string;
  brandId?: string | null;
  categoryId?: string | null;
  start: string;
  end: string;
  rebateBase: RebateBase;
  vatBasis: VatBasis;
  remarks?: string | null;
  terms: AgreementTermInput[];
  annexure: AgreementAnnexureInput[];
  /** Submit in the same write (routing fills levels 1 and 2). */
  submit?: boolean;
}

/** What one Rebate Accruer run did. `ran` is false when nothing was due (nothing is written then). */
export interface AccruerReport {
  ran: boolean;
  accruals: RebateAccrual[];
  settlements: RebateSettlement[];
  /** Agreements the run moved to Expired (past End_Date or Terminate_Date; the final period accrued first). */
  expired: string[];
  summary: string;
}

export interface AgreementsApi {
  list(): Promise<Agreement[]>;
  get(id: string): Promise<Agreement | null>;
  elements(): Promise<AgreementElement[]>;
  accruals(f?: { agreementId?: string; settlementId?: string }): Promise<RebateAccrual[]>;
  settlements(f?: { agreementId?: string }): Promise<RebateSettlement[]>;
  /** The agreement builder (Commercial Finance): a draft at AGR.DRAFT, or submitted at once. */
  create(input: AgreementInput): Promise<Agreement>;
  /** Draft or Returned by principal → routing at submit → the first level (the full chain re-runs after a principal return). */
  submit(id: string, input: { byPersonId: string }): Promise<Agreement>;
  /** Level 1 or 2 (the level's approver): the stamp, then the next level, the principal, or Active (supersede on entry). */
  approve(id: string, input: { byPersonId: string; note?: string | null }): Promise<Agreement>;
  /** Level 1 or 2 back to Draft with a note (Send_Back_Count + 1). */
  sendBack(id: string, input: { byPersonId: string; note: string }): Promise<Agreement>;
  /** The principal (its own agreements only): approve → Active; dispute with a reason → Returned by principal. */
  principalDecide(id: string, input: { byPersonId: string; decision: "approve" | "dispute"; reason?: string | null }): Promise<Agreement>;
  /** Active: Terminated + Terminate_Date (accruals stop after it; the Accruer expires it the day after). */
  terminate(id: string, input: { byPersonId: string; date: string; reason: string }): Promise<Agreement>;
  /** The Rebate Accruer (Rules): every ended period not yet accrued, one settlement per agreement × period; expiry. One agreement only when named. */
  runAccruer(input: { byPersonId: string; trigger: "run_now" | "catch_up"; agreementId?: string }): Promise<AccruerReport>;
  /** Finance review (Claims Analyst): the split per accrual row, parked on entry to posting approval. */
  reviewSettlement(id: string, input: { byPersonId: string; comments?: string | null }): Promise<RebateSettlement>;
  /** Posting approval (a Commercial Finance person, never an agent, D29): approve posts; send back reverses the parked set. */
  decideSettlement(id: string, input: { byPersonId: string; decision: "approve" | "send_back"; note?: string | null }): Promise<RebateSettlement>;
  /** ERP posting: the simulated references are back → Completed, the accruals Settled. */
  completeSettlement(id: string, input: { byPersonId: string }): Promise<RebateSettlement>;
}

export interface Services {
  readonly kind: "demo" | "kissflow";
  masters: MastersApi;
  envelopes: EnvelopesApi;
  promotions: PromotionsApi;
  /** The trade activity on the Phase 2 graph (rebase). */
  tradeActivities: TradeActivitiesApi;
  execution: ExecutionApi;
  performance: PerformanceApi;
  claims: ClaimsApi;
  disputes: DisputesApi;
  settlements: SettlementsApi;
  claimPacks: ClaimPacksApi;
  learning: LearningApi;
  agents: AgentsApi;
  activity: ActivityApi;
  config: ConfigApi;
  /** Trade agreements, rebate accruals and settlements (rebase Phase 5). */
  agreements: AgreementsApi;
  summary(scope?: SummaryScope): Promise<WorldSummary>;
  /** Called after every write with the collections it changed. */
  subscribe(listener: ServicesListener): Unsubscribe;
  /** Restores the starting state (Reset demo). */
  reset(): Promise<void>;
}
