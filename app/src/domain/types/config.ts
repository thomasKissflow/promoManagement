// The configuration layer (rebase design v2 §3): what Admin › Configuration edits and what the routing, tax and
// posting engines read. Plain data only. Rows are retired, never deleted. Generic defaults only: no customer
// currency, ERP codes or acronyms (D36); finance codes are neutral placeholders until a customer maps its own.
import type { Aed, Id, IsoDateTime, RecordKind } from "./common";
import type { PartnerTier } from "./master";

export type ConfigStatus = "active" | "retired";

// ── Organisation ────────────────────────────────────────────────────────────────────────────────────────────────

/** A company code: country, currency and the default tax class for its lines (§3.7: one by default, several allowed). */
export interface LegalEntity {
  id: Id;
  code: string;
  name: string;
  /** ISO 3166 alpha-2. */
  country: string;
  /** ISO 4217. Display money stays AED in the POC (formatAed). */
  currency: string;
  /** Tax class code used when a line has no class of its own (PG Tax Class, same country). */
  defaultTaxClass: string;
  status: ConfigStatus;
}

export type SalesUnitType = "region" | "branch" | "channel";

/** An organisation unit (region, branch or channel). Directory rows and accounts are scoped by it. */
export interface SalesUnit {
  id: Id;
  code: string;
  name: string;
  unitType: SalesUnitType | null;
  legalEntityId: Id;
  status: ConfigStatus;
}

/** Customer groups (list PG_Customer_Group, §3.7). */
export const CUSTOMER_GROUPS = [
  { key: "modern_trade", label: "Modern Trade / Key Account" },
  { key: "traditional_trade", label: "Traditional Trade" },
  { key: "food_service", label: "Food Service" },
  { key: "e_commerce", label: "E-Commerce" }
] as const;
export type CustomerGroup = (typeof CUSTOMER_GROUPS)[number]["key"];

/** Outlet classes (list PG_Outlet_Class, §3.7): an outlet type, not a grade. */
export const OUTLET_CLASSES = [
  { key: "hypermarket", label: "Hypermarket" },
  { key: "supermarket", label: "Supermarket" },
  { key: "convenience", label: "Convenience" },
  { key: "wholesale", label: "Wholesale" }
] as const;
export type OutletClass = (typeof OUTLET_CLASSES)[number]["key"];

// ── Activity types ──────────────────────────────────────────────────────────────────────────────────────────────

export type ActivityClass = "promotion" | "returns";
/** Drives the posting rules (§3.5). */
export type PostingClass = "discount" | "service";
/** The proof the evidence gate expects for the type. */
export type ProofRule = "document" | "photo" | "sell_out" | "invoice";
export type OptionalStep = "customer_acceptance" | "readiness" | "review";

/** Class › type, with its posting class, proof rule and optional steps (PG Activity Type). */
export interface ActivityType {
  id: Id;
  code: string;
  activityClass: ActivityClass;
  name: string;
  postingClass: PostingClass;
  proofRule: ProofRule;
  optionalSteps: OptionalStep[];
  status: ConfigStatus;
  notes: string;
}

// ── Approval rules and presets (§3.2) ──────────────────────────────────────────────────────────────────────────

export type ApprovalPresetKey = "reference" | "governed" | "lean" | "custom";
/** Which graph a rule applies to: the activity, the agreement, re-approval after a finance change, or a retroactive activity. */
export type RuleProcess = "activity" | "agreement" | "reapproval" | "retro";
export type ApprovalLevel = 1 | 2 | 3 | 4;
export const APPROVAL_LEVELS: readonly ApprovalLevel[] = [1, 2, 3, 4];
/** Required beats If found, which beats Off (strictest matching rule wins, BR3). */
export type LevelMode = "required" | "if_found" | "off";
export type FundsMode = "required" | "off";
export type PrincipalMode = "if_cofunding_and_workspace" | "if_workspace" | "always" | "off";
export type WorkspaceCondition = "any" | "yes" | "no";

/** One row of PG Approval Rule (the authority matrix id is kept). Every active matching rule applies. */
export interface ApprovalRule {
  id: Id;
  name: string;
  preset: ApprovalPresetKey;
  process: RuleProcess;
  order: number;
  /** Co-funding %, inclusive. "= 100" is min = max = 100; "≠ 100" is 0–99.99. */
  cofundingMin: number;
  cofundingMax: number;
  principalWorkspace: WorkspaceCondition;
  /** Entity currency, inclusive; null = unbounded. */
  amountMin: Aed | null;
  amountMax: Aed | null;
  /** % of the envelope used after this plan; null = any. */
  utilisationMin: number | null;
  activityTypeId: Id | null;
  customerGroup: CustomerGroup | null;
  accountTier: PartnerTier | null;
  /** Modes for levels 1–4 (re-approval R1–R4 reads the same slots). */
  levelModes: [LevelMode, LevelMode, LevelMode, LevelMode];
  fundsMode: FundsMode;
  principalMode: PrincipalMode;
  effectiveFrom: IsoDateTime;
  effectiveTo: IsoDateTime | null;
  status: ConfigStatus;
  /** Kept for people; never parsed. */
  notes: string;
}

export type NoMatchMode = "block" | "fallback" | "skip";
export type SodMode = "next_candidate" | "off";
export type EscalationFallbackStep = "next_level" | "fallback_position" | "admin";

export interface ApprovalPresetMeta {
  label: string;
  summary: string;
  /** The controls a preset switch writes to the policy keys routing.noMatch and routing.sod. */
  controls: { noMatch: NoMatchMode; sod: SodMode };
}

export const APPROVAL_PRESETS: Record<ApprovalPresetKey, ApprovalPresetMeta> = {
  reference: {
    label: "Reference",
    summary: "The reference distributor's level logic exactly: levels run if someone is found, no amount rule, no funds step. Retroactive activities need no approval (a control gap, labelled).",
    controls: { noMatch: "skip", sod: "off" }
  },
  governed: {
    label: "Governed",
    summary: "Reference levels plus controls: levels 1–3 required, level 4 below full principal funding or above 500,000, funds review at 90% envelope use, no silent skip, segregation of duties.",
    controls: { noMatch: "block", sod: "next_candidate" }
  },
  lean: {
    label: "Lean",
    summary: "Today's amount tiers: funds review always, level 2 between 150,000 and 500,000, level 4 above 500,000 or for strategic accounts.",
    controls: { noMatch: "block", sod: "next_candidate" }
  },
  custom: {
    label: "Custom",
    summary: "Your own rules, starting from a copy of another preset.",
    controls: { noMatch: "block", sod: "next_candidate" }
  }
};

// ── Positions and the approver directory (§3.3) ────────────────────────────────────────────────────────────────

/** List PG_Position. Each distributor's own job titles are relabels in the stage map (D34). */
export const POSITIONS = [
  { key: "key_account_lead", label: "Key Account Lead" },
  { key: "sales_manager", label: "Sales Manager" },
  { key: "sales_unit_head", label: "Sales Unit Head" },
  { key: "commercial_director", label: "Commercial Director" },
  { key: "finance_reviewer", label: "Finance Reviewer" },
  { key: "posting_approver", label: "Posting Approver" },
  { key: "finance_controller", label: "Finance Controller" }
] as const;
export type PositionKey = (typeof POSITIONS)[number]["key"];

export type DirectoryProcessScope = "all" | "activity" | "agreement" | "deduction";
export type DirectoryRoleType = "primary" | "escalation";

/** The scope columns of a directory row. Blank (null) means All; masters never hold an "ALL" row. */
export interface DirectoryScope {
  legalEntityId: Id | null;
  salesUnitId: Id | null;
  principalId: Id | null;
  customerGroup: CustomerGroup | null;
  outletClass: OutletClass | null;
  customerChain: string | null;
  /** A retail partner (customer account) id. */
  customerAccountId: Id | null;
}
export const DIRECTORY_SCOPE_KEYS = ["legalEntityId", "salesUnitId", "principalId", "customerGroup", "outletClass", "customerChain", "customerAccountId"] as const satisfies readonly (keyof DirectoryScope)[];

/** Who fills a position for a scope. One person per row; joint approvers are rows with the same scope and Priority. */
export interface DirectoryRow extends DirectoryScope {
  id: Id;
  key: string;
  processScope: DirectoryProcessScope;
  position: PositionKey;
  roleType: DirectoryRoleType;
  /** PG Person: segregation of duties compares this identity, never the Kissflow user (D36). */
  personId: Id;
  /** Lower wins; default 100. */
  priority: number;
  effectiveFrom: IsoDateTime;
  effectiveTo: IsoDateTime | null;
  status: ConfigStatus;
  source: "manual" | "import" | "reference_migration";
  notes: string;
}

export type DelegationKind = "cover" | "handover";
export type DelegationStatus = "planned" | "active" | "ended" | "cancelled";

/** Temporary cover or handover, with its history (PG Delegation). */
export interface Delegation {
  id: Id;
  fromPersonId: Id;
  toPersonId: Id;
  kind: DelegationKind;
  /** Optional filters; null = every position / unit the person holds. */
  position: PositionKey | null;
  salesUnitId: Id | null;
  startDate: IsoDateTime;
  /** Inclusive last day; null = open-ended (a handover). */
  endDate: IsoDateTime | null;
  reassignOpenTasks: boolean;
  status: DelegationStatus;
  appliedOn: IsoDateTime | null;
  revertedOn: IsoDateTime | null;
  log: Array<{ at: IsoDateTime; itemId: Id; note: string }>;
}

// ── Stage map (§3.4) ────────────────────────────────────────────────────────────────────────────────────────────

export type StageProcess = "activity" | "agreement" | "rebate_settlement" | "change_request" | "deduction";

/** About 12 spine stages; the lifecycle spine follows relabels. */
export const SPINE_STAGES = [
  { key: "request", label: "Request" },
  { key: "routing", label: "Role assignment" },
  { key: "approval", label: "Approval" },
  { key: "principal", label: "Principal" },
  { key: "approved", label: "Approved" },
  { key: "execution", label: "Execution" },
  { key: "finance", label: "Finance review" },
  { key: "posting", label: "Posting" },
  { key: "principal_acceptance", label: "Principal acceptance" },
  { key: "review", label: "Review" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" }
] as const;
export type SpineStage = (typeof SPINE_STAGES)[number]["key"];

/** Stage code → label, level, position and placeholder ERP statuses. Keyed on codes, not on step names. */
export interface StageMapRow {
  id: Id;
  process: StageProcess;
  /** Unique, e.g. "ACT.L1". */
  stageCode: string;
  /** Neutral and frozen; null for markers that are not Kissflow steps (ACT.ROUTE) and internal statuses. */
  nativeStepId: string | null;
  nativeStepName: string | null;
  /** The business label, shown in the Custom UI only. */
  label: string;
  spineStage: SpineStage;
  /** Numbered within each process; null outside the level stages. */
  approvalLevel: ApprovalLevel | null;
  position: PositionKey | null;
  /** The primary stage code this overdue twin escalates. */
  overdueTwinOf: string | null;
  erpStatus: string | null;
  erpSendBackStatus: string | null;
  erpCancelStatus: string | null;
  cancelPhase: "pre_approval" | "post_approval" | null;
  openClosed: "open" | "closed" | "cancelled";
  sortOrder: number;
  status: ConfigStatus;
}

// ── Finance mapping (§3.5) ──────────────────────────────────────────────────────────────────────────────────────

export type TaxKind = "standard" | "zero" | "exempt" | "out_of_scope";

/** Tax class × country → rate (per-line tax). */
export interface TaxClass {
  id: Id;
  /** Class code, unique per country, e.g. "standard". */
  classCode: string;
  name: string;
  country: string;
  kind: TaxKind;
  /** Percent, e.g. 5. */
  ratePct: number;
  /** Neutral placeholder tax code. */
  taxCode: string;
  status: ConfigStatus;
}

export type GlComponent = "distributor_share" | "margin_adjustment" | "fund_draw";

/** GL account per posting component. Codes are neutral placeholders. */
export interface GlAccount {
  id: Id;
  component: GlComponent;
  name: string;
  account: string;
  documentType: string;
  postingKey: string;
  taxCode: string;
  status: ConfigStatus;
}

export type PostingRuleKind = "recovery" | "principal_tax" | "customer_document";
/** Local when the principal's origin country equals the entity's country (reference). */
export type PrincipalOrigin = "local" | "foreign";
/** Three-state fund check: NA when the principal has no fund account or the fund module is off. */
export type FundCheck = "na" | "yes" | "no";
export type RecoveryMethod = "debit_note" | "fund_draw";

/** One dataform, three rule kinds. Key columns a kind does not use are null. */
export interface PostingRule {
  id: Id;
  kind: PostingRuleKind;
  // keys
  principalOrigin: PrincipalOrigin | null;
  postingClass: PostingClass | null;
  fundCheck: FundCheck | null;
  entityCountry: string | null;
  customerCountry: string | null;
  // outputs
  method: RecoveryMethod | null;
  documentType: string | null;
  postingKey: string | null;
  debitNoteRequired: boolean | null;
  taxCode: string | null;
  taxCalculated: boolean | null;
  status: ConfigStatus;
  notes: string;
}

/** Margin % by principal × activity class or type. No row = 0%. */
export interface PrincipalMargin {
  id: Id;
  principalId: Id;
  activityClass: ActivityClass | null;
  activityTypeId: Id | null;
  marginPct: number;
  status: ConfigStatus;
}

// ── Notifications and dispute routes (§3.8) ────────────────────────────────────────────────────────────────────

export type NotificationEvent =
  | "submitted" | "level_pending" | "sent_back" | "escalated" | "principal_approval_needed" | "activity_approved" | "cancel_requested"
  | "cancellation_approved" | "cancelled_during_campaign" | "proof_due" | "finance_returned" | "posted" | "principal_comment" | "principal_dispute"
  | "deduction_to_claim" | "rebate_due" | "agreement_activated" | "draft_retired" | "bulk_import_completed" | "delegation_changed"
  | "routing_blocked" | "routing_tampered";

export type ContactRole = "trade" | "marketing" | "finance" | "claims";

export type NotificationRecipient =
  | { kind: "initiator" }
  | { kind: "level_approvers"; level: ApprovalLevel | "current" | "previous" }
  | { kind: "approvers_of_record" }
  | { kind: "escalation" }
  | { kind: "finance_reviewer" }
  | { kind: "posting_approver" }
  | { kind: "principal_contacts"; contactRole: ContactRole | null }
  | { kind: "customer_contact" }
  | { kind: "admin" }
  | { kind: "requester" }
  | { kind: "route_owner" }
  | { kind: "claimers" }
  | { kind: "role_queue"; role: "finance" | "claims" }
  | { kind: "agreement_owner" }
  | { kind: "delegate" }
  | { kind: "absent_person" };

/** Event × recipients × template. No recipient is hard-coded anywhere else. */
export interface NotificationRule {
  id: Id;
  code: string;
  event: NotificationEvent;
  recipients: NotificationRecipient[];
  channel: "in_app" | "email";
  /** Templates with {{tokens}}. */
  subjectEn: string;
  bodyEn: string;
  subjectAr: string;
  bodyAr: string;
  /** Days relative to the event (negative = before a due date). */
  daysOffset: number;
  active: boolean;
}

/** Outbox: in-app notices and simulated email. */
export interface NotificationLogEntry {
  id: Id;
  ruleId: Id | null;
  event: NotificationEvent;
  recipientPersonId: Id | null;
  recipientLabel: string;
  channel: "in_app" | "email";
  subject: string;
  body: string;
  record: { flow: string; id: Id };
  at: IsoDateTime;
  status: "queued" | "sent" | "read";
}

/** The eight PG Dispute Reason list values (the five legacy keys plus three). */
export type DisputeRouteReason = "missing_evidence" | "duplicate" | "over_claim" | "rate_mismatch" | "quantity_mismatch" | "price_mismatch" | "outside_window" | "not_in_plan";

/** Reason → category → route target → extra approval. */
export interface DisputeRoute {
  id: Id;
  reason: DisputeRouteReason;
  label: string;
  category: "finance" | "non_finance" | "other";
  counterparty: "principal" | "customer" | "both";
  routeTo: "finance" | "initiator" | "level_3";
  /** Adds a level-4 approval of the settlement. */
  requiresExtraApproval: boolean;
  slaDays: number;
  active: boolean;
}

// ── Policy timers and switches (§3.6) ──────────────────────────────────────────────────────────────────────────

/** Every configuration policy key and its value type. */
export interface PolicyValues {
  "routing.preset": ApprovalPresetKey;
  "sla.approvalDays": number;
  "sla.escalateToSecondary": boolean;
  "proof.graceDays": number;
  "exec.autoConfirmAtStart": boolean;
  "deduction.claimWindowDays": number;
  "deduction.claimerPositions": PositionKey[];
  "draft.retireAfterDays": number;
  "change.windowDays": number;
  "cancel.duringCampaignLevel": ApprovalLevel;
  "cancel.approverLevel": ApprovalLevel;
  "cancel.allowAfterProof": boolean;
  "retro.approvalLevels": ApprovalLevel[];
  "retro.capPct": number;
  "envelope.gate": "advisory" | "blocking" | "off";
  "fund.moduleEnabled": boolean;
  "routing.noMatch": NoMatchMode;
  "routing.fallbackPosition": PositionKey;
  "routing.sod": SodMode;
  "routing.escalationFallback": EscalationFallbackStep[];
  "finance.assignment": "role_queue_preferred" | "role_queue";
  "settler.mayCompleteFinanceReview": boolean;
  "settler.mayApprovePosting": boolean;
  "agreement.endAtFiscalYearEnd": boolean;
  "agreement.principalApproval": PrincipalMode;
  "rebate.autoCreateLimit": Aed;
  "erp.postingDelay": "next_catch_up" | "immediate";
  "erp.statusConvention.activity": "pending" | "last_approved";
  "erp.statusConvention.agreement": "pending" | "last_approved";
  "notify.customerOnCancelDuringCampaign": boolean;
  "bulk.allowStepJump": boolean;
}
export type PolicyKey = keyof PolicyValues;
export type PolicyGroup = "routing" | "timers" | "cancellation" | "finance" | "agreements" | "notifications" | "imports";

/** One PG Policy key row. `assumption` marks a timer default the customer has not confirmed (D36). */
export interface PolicySetting {
  id: Id;
  key: PolicyKey;
  value: PolicyValues[PolicyKey];
  label: string;
  group: PolicyGroup;
  unit: string | null;
  assumption: boolean;
  /** Fixed in code for the POC (shown read-only). */
  locked: boolean;
  note: string;
}

/** The shipped defaults (§3.6). Engines fall back to these when a key has no row. */
export const CONFIG_POLICY_DEFAULTS: PolicyValues = {
  "routing.preset": "governed",
  "sla.approvalDays": 3,
  "sla.escalateToSecondary": true,
  "proof.graceDays": 5,
  "exec.autoConfirmAtStart": true,
  "deduction.claimWindowDays": 14,
  "deduction.claimerPositions": ["key_account_lead", "sales_manager", "sales_unit_head"],
  "draft.retireAfterDays": 7,
  "change.windowDays": 15,
  "cancel.duringCampaignLevel": 2,
  "cancel.approverLevel": 3,
  "cancel.allowAfterProof": false,
  "retro.approvalLevels": [1, 3],
  "retro.capPct": 100,
  "envelope.gate": "advisory",
  "fund.moduleEnabled": true,
  "routing.noMatch": "block",
  "routing.fallbackPosition": "sales_unit_head",
  "routing.sod": "next_candidate",
  "routing.escalationFallback": ["next_level", "fallback_position", "admin"],
  "finance.assignment": "role_queue_preferred",
  "settler.mayCompleteFinanceReview": true,
  "settler.mayApprovePosting": false,
  "agreement.endAtFiscalYearEnd": false,
  "agreement.principalApproval": "if_workspace",
  "rebate.autoCreateLimit": 150_000,
  "erp.postingDelay": "next_catch_up",
  "erp.statusConvention.activity": "pending",
  "erp.statusConvention.agreement": "last_approved",
  "notify.customerOnCancelDuringCampaign": true,
  "bulk.allowStepJump": false
};

/**
 * Keys fixed in code (design §3.6, D29): posting approval stays human and there is no bulk step jump. The services
 * refuse to change them and ignore a Kissflow Is_Locked edit, so a native edit cannot unlock them.
 */
export const LOCKED_POLICY_KEYS: ReadonlySet<PolicyKey> = new Set<PolicyKey>(["settler.mayApprovePosting", "bulk.allowStepJump"]);

// ── The configuration world ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Every configuration collection. World extends it (plan T1.3: the services read and write these through the same
 * stores as every other collection); engines take Pick<ConfigWorld, …> slices.
 */
export interface ConfigWorld {
  legalEntities: LegalEntity[];
  salesUnits: SalesUnit[];
  activityTypes: ActivityType[];
  approvalRules: ApprovalRule[];
  approverDirectory: DirectoryRow[];
  delegations: Delegation[];
  notificationRules: NotificationRule[];
  notificationLog: NotificationLogEntry[];
  stageMap: StageMapRow[];
  taxClasses: TaxClass[];
  glAccounts: GlAccount[];
  postingRules: PostingRule[];
  principalMargins: PrincipalMargin[];
  disputeRoutes: DisputeRoute[];
  policySettings: PolicySetting[];
}
export type ConfigCollectionKey = keyof ConfigWorld;

export const CONFIG_COLLECTION_KEYS = [
  "legalEntities", "salesUnits", "activityTypes", "approvalRules", "approverDirectory", "delegations", "notificationRules", "notificationLog",
  "stageMap", "taxClasses", "glAccounts", "postingRules", "principalMargins", "disputeRoutes", "policySettings"
] as const satisfies readonly ConfigCollectionKey[];

/** One row of a configuration collection. */
export type ConfigRow<K extends ConfigCollectionKey> = ConfigWorld[K][number];

/** The activity-log record kind of each configuration collection (one PG Activity Log row per configuration write). */
export const CONFIG_RECORD_KIND = {
  legalEntities: "legalEntity", salesUnits: "salesUnit", activityTypes: "activityType", approvalRules: "approvalRule", approverDirectory: "directoryRow",
  delegations: "delegation", notificationRules: "notificationRule", notificationLog: "notification", stageMap: "stageMapRow", taxClasses: "taxClass",
  glAccounts: "glAccount", postingRules: "postingRule", principalMargins: "principalMargin", disputeRoutes: "disputeRoute", policySettings: "policySetting"
} as const satisfies Record<ConfigCollectionKey, RecordKind>;

// ── Labels: each configuration value set, key → the item of its Kissflow list (rebase T1.1 lists) ────────────────
/**
 * The one source of the configuration value sets: the services validate against these keys (a Select value outside
 * its Kissflow list is silently cleared by Kissflow, P9), the Kissflow mapping writes these labels, the UI shows them.
 */
export const CONFIG_LABELS = {
  configStatus: { active: "Active", retired: "Retired" } satisfies Record<ConfigStatus, string>,
  unitType: { region: "Region", branch: "Branch", channel: "Channel" } satisfies Record<SalesUnitType, string>,
  customerGroup: Object.fromEntries(CUSTOMER_GROUPS.map((x) => [x.key, x.label])) as Record<CustomerGroup, string>,
  outletClass: Object.fromEntries(OUTLET_CLASSES.map((x) => [x.key, x.label])) as Record<OutletClass, string>,
  engagement: { portal: "Portal", offline: "Offline" } satisfies Record<"portal" | "offline", string>,
  checkpoint: { pre_plan: "Pre-plan", post_approval: "Post-approval", both: "Both" } satisfies Record<"pre_plan" | "post_approval" | "both", string>,
  activityClass: { promotion: "Promotion", returns: "Returns" } satisfies Record<ActivityClass, string>,
  postingClass: { discount: "Discount", service: "Service" } satisfies Record<PostingClass, string>,
  proofRule: { document: "Document", photo: "Photo", sell_out: "Sell-out", invoice: "Invoice" } satisfies Record<ProofRule, string>,
  optionalStep: { customer_acceptance: "Customer acceptance", readiness: "Readiness", review: "Review" } satisfies Record<OptionalStep, string>,
  preset: { reference: "Reference", governed: "Governed", lean: "Lean", custom: "Custom" } satisfies Record<ApprovalPresetKey, string>,
  ruleProcess: { activity: "Activity", agreement: "Agreement", reapproval: "Re-approval", retro: "Retro" } satisfies Record<RuleProcess, string>,
  levelMode: { required: "Required", if_found: "If found", off: "Off" } satisfies Record<LevelMode, string>,
  fundsMode: { required: "Required", off: "Off" } satisfies Record<FundsMode, string>,
  principalMode: { if_cofunding_and_workspace: "If co-funding and workspace", if_workspace: "If workspace", always: "Always", off: "Off" } satisfies Record<PrincipalMode, string>,
  workspace: { any: "Any", yes: "Yes", no: "No" } satisfies Record<WorkspaceCondition, string>,
  position: Object.fromEntries(POSITIONS.map((x) => [x.key, x.label])) as Record<PositionKey, string>,
  directoryScope: { all: "All", activity: "Activity", agreement: "Agreement", deduction: "Deduction" } satisfies Record<DirectoryProcessScope, string>,
  directoryRoleType: { primary: "Primary", escalation: "Escalation" } satisfies Record<DirectoryRoleType, string>,
  directorySource: { manual: "Manual", import: "Import", reference_migration: "Reference migration" } satisfies Record<DirectoryRow["source"], string>,
  delegationKind: { cover: "Temporary cover", handover: "Handover" } satisfies Record<DelegationKind, string>,
  delegationStatus: { planned: "Planned", active: "Active", ended: "Ended", cancelled: "Cancelled" } satisfies Record<DelegationStatus, string>,
  stageProcess: { activity: "Activity", agreement: "Agreement", rebate_settlement: "Rebate settlement", change_request: "Change request", deduction: "Deduction" } satisfies Record<StageProcess, string>,
  spineStage: Object.fromEntries(SPINE_STAGES.map((x) => [x.key, x.label])) as Record<SpineStage, string>,
  cancelPhase: { pre_approval: "Pre-approval", post_approval: "Post-approval" } satisfies Record<NonNullable<StageMapRow["cancelPhase"]>, string>,
  openClosed: { open: "Open", closed: "Closed", cancelled: "Cancelled" } satisfies Record<StageMapRow["openClosed"], string>,
  taxKind: { standard: "Standard", zero: "Zero-rated", exempt: "Exempt", out_of_scope: "Out of scope" } satisfies Record<TaxKind, string>,
  glComponent: { distributor_share: "Distributor share", margin_adjustment: "Margin adjustment", fund_draw: "Fund draw" } satisfies Record<GlComponent, string>,
  postingRuleKind: { recovery: "Recovery", principal_tax: "Principal tax", customer_document: "Customer document" } satisfies Record<PostingRuleKind, string>,
  principalOrigin: { local: "Local", foreign: "Foreign" } satisfies Record<PrincipalOrigin, string>,
  fundCheck: { na: "NA", yes: "Yes", no: "No" } satisfies Record<FundCheck, string>,
  recoveryMethod: { debit_note: "Debit note", fund_draw: "Fund draw" } satisfies Record<RecoveryMethod, string>,
  notificationEvent: {
    submitted: "Submitted", level_pending: "Level pending", sent_back: "Sent back", escalated: "Escalated", principal_approval_needed: "Principal approval needed", activity_approved: "Activity approved",
    cancel_requested: "Cancel requested", cancellation_approved: "Cancellation approved", cancelled_during_campaign: "Cancelled during campaign", proof_due: "Proof due", finance_returned: "Finance returned",
    posted: "Posted", principal_comment: "Principal comment", principal_dispute: "Principal dispute", deduction_to_claim: "Deduction to claim", rebate_due: "Rebate due", agreement_activated: "Agreement activated",
    draft_retired: "Draft retired", bulk_import_completed: "Bulk import completed", delegation_changed: "Delegation changed", routing_blocked: "Routing blocked", routing_tampered: "Routing tampered"
  } satisfies Record<NotificationEvent, string>,
  notificationChannel: { in_app: "In-app", email: "Email" } satisfies Record<NotificationRule["channel"], string>,
  notificationStatus: { queued: "Queued", sent: "Sent", read: "Read" } satisfies Record<NotificationLogEntry["status"], string>,
  disputeReason: {
    missing_evidence: "Missing Evidence", duplicate: "Duplicate Deduction", over_claim: "Over-claim vs Plan", rate_mismatch: "Rate Mismatch", quantity_mismatch: "Quantity Mismatch", price_mismatch: "Pricing Issue",
    outside_window: "Outside Window", not_in_plan: "Other"
  } satisfies Record<DisputeRouteReason, string>,
  disputeCategory: { finance: "Finance-related", non_finance: "Non-finance", other: "Other" } satisfies Record<DisputeRoute["category"], string>,
  counterparty: { principal: "Principal", customer: "Retail Partner", both: "Both" } satisfies Record<DisputeRoute["counterparty"], string>,
  routeTo: { finance: "Finance", initiator: "Initiator", level_3: "Level 3" } satisfies Record<DisputeRoute["routeTo"], string>,
  personStatus: { active: "Active", inactive: "Inactive", left: "Left" } satisfies Record<"active" | "inactive" | "left", string>,
  contactRole: { trade: "Trade", marketing: "Marketing", finance: "Finance", claims: "Claims" } satisfies Record<ContactRole, string>,
  policyGroup: { routing: "Routing", timers: "Timers", cancellation: "Cancellation", finance: "Finance", agreements: "Agreements", notifications: "Notifications", imports: "Imports" } satisfies Record<PolicyGroup, string>
} as const;

/** The recipient kinds a notification rule may name. */
export const NOTIFICATION_RECIPIENT_KINDS = [
  "initiator", "level_approvers", "approvers_of_record", "escalation", "finance_reviewer", "posting_approver", "principal_contacts", "customer_contact", "admin", "requester", "route_owner",
  "claimers", "role_queue", "agreement_owner", "delegate", "absent_person"
] as const satisfies readonly NotificationRecipient["kind"][];

/**
 * Rows keyed by a code take their id from it (the seed's rule, kept by the services for new rows, and how the Kissflow
 * reader names a row it reads: these flows store the code, not the id). The code is fixed once the row exists.
 */
export const CONFIG_ID_FROM_KEY = {
  approverDirectory: (key: string): Id => key.trim().toLowerCase(),
  notificationRules: (code: string): Id => code.trim().toLowerCase(),
  stageMap: (stageCode: string): Id => `stg-${stageCode.trim().toLowerCase().replace(/[._]/g, "-")}`,
  policySettings: (key: string): Id => `pol-${key.trim().replace(/\./g, "-")}`
} as const;
