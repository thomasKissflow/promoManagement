// PG Trade Agreement, its terms and annexure, the element catalogue, PG Rebate Accrual and PG Rebate Settlement
// (rebase design v2 §2.8, §2.9, Phase 5; backend PHASE45-FLOWS.md, D128, D129). An agreement is an annual principal ×
// customer contract: Draft → level 1 → level 2 → principal (when routing says so) → Active → Expired → Closed. Its terms
// are one row each (a slab is several rows of the same element: From inclusive, To exclusive, blank To = no upper
// limit). The Rebate Accruer (Rules) writes one accrual per agreement × term × period and one settlement per agreement ×
// period; a settlement runs Finance review → Posting approval (a person, D29) → ERP posting (simulated) → Completed.
// Trimmed for the POC (scope list): progressive slabs, payout conditions, renewal copy, the fiscal-year-end policy, F5
// terms text, the Amend change. Plain data only.
import type { Aed, Id, IsoDateTime } from "./common";
import type { PostingSetFields } from "./posting";

export const AGREEMENT_STAGE_CODES = ["AGR.DRAFT", "AGR.L1", "AGR.L2", "AGR.PRINCIPAL", "AGR.PRINCIPAL_RET", "AGR.ACTIVE", "AGR.EXPIRED", "AGR.CLOSED"] as const;
export type AgreementStageCode = (typeof AGREEMENT_STAGE_CODES)[number];

export const REBATE_STAGE_CODES = ["REB.FIN", "REB.POST_APPR", "REB.ERP", "REB.DONE"] as const;
export type RebateStageCode = (typeof REBATE_STAGE_CODES)[number];

export type AgreementKind = "new" | "renewal";
export type AgreementAccountLevel = "chain" | "account";
export type RebateBase = "net_excl_excise" | "net_incl_excise" | "gross_incl_excise" | "gross_excl_excise" | "units_incl_free" | "units_excl_free";
export type VatBasis = "excluding" | "including";
export type ElementFamily = "visibility" | "rebates" | "data" | "listing" | "logistics" | "events" | "advertising";
export type CalcType = "slab" | "fixed";
export type FundedBy = "distributor" | "principal" | "shared";
export type RebateFrequency = "monthly" | "quarterly" | "half_yearly" | "yearly" | "on_actuals";
export type AccrualBasis = "sales" | "fixed";
export type AccrualStatus = "pending" | "in_settlement" | "settled" | "void";

/** PG Agreement Element: the catalogue (seeded, read-only). Slab is allowed on sales-based rows only. */
export interface AgreementElement {
  id: Id;
  code: string;
  name: string;
  family: ElementFamily;
  isSalesBased: boolean;
  slabAllowed: boolean;
  defaultFrequency: RebateFrequency;
  status: "active" | "retired";
}

/** PG Agreement Term: one term, or one band of a slab. */
export interface AgreementTerm {
  id: Id;
  agreementId: Id;
  order: number;
  /** The term's name; the bands of one slab share it. */
  title: string;
  elementId: Id;
  /** Copies from the element. */
  elementFamily: ElementFamily;
  isSalesBased: boolean;
  calcType: CalcType;
  /** Slab bands: From inclusive, To exclusive; a blank To means no upper limit. */
  slabFrom: Aed | null;
  slabTo: Aed | null;
  /** ≤ 100. */
  ratePct: number | null;
  fixedAnnualAmount: Aed | null;
  fundedBy: FundedBy;
  /** Only when Shared. */
  sharedPrincipalPct: number | null;
  frequency: RebateFrequency;
  /** Set on activation and after each accrual: the day after the next period to accrue ends; null once none is left. */
  nextAccrualDate: IsoDateTime | null;
  customerScopeNote: string | null;
  remarks: string | null;
}

/** PG Agreement Annexure: execution detail per element (the reference's eight fields). */
export interface AgreementAnnexure {
  id: Id;
  agreementId: Id;
  termId: Id | null;
  elementId: Id;
  title: string;
  guidelines: string | null;
  fixtureDimension: string | null;
  numberOfDisplays: number | null;
  numberOfFlyers: number | null;
  duration: string | null;
  regionBranch: string | null;
  supplementaryRemarks: string | null;
}

/** One approval level of an agreement: who routing named, and who approved (the stamp). */
export interface AgreementLevel {
  level: 1 | 2;
  approverIds: Id[];
  approvedById: Id | null;
  approvedAt: IsoDateTime | null;
}

export interface Agreement {
  /** Agreement_Reference: principal code + customer code + counter, e.g. "AGR-HAL-PAL-001". */
  id: Id;
  title: string;
  kind: AgreementKind;
  legalEntityId: Id;
  principalId: Id;
  accountLevel: AgreementAccountLevel;
  /** The retail partner (a chain or an account). */
  customerAccountId: Id;
  settlementAccount: string | null;
  salesUnitIds: Id[];
  /** The single unit routing reads (the reference routed on a code derived from a multi-select). */
  routingSalesUnitId: Id;
  brandId: Id | null;
  categoryId: Id | null;
  start: IsoDateTime;
  /** The last day, inclusive. */
  end: IsoDateTime;
  rebateBase: RebateBase;
  vatBasis: VatBasis;
  /** principal + entity + customer (computed, required). */
  comboKey: string;
  supersedes: Id | null;
  stageCode: AgreementStageCode;
  stageEnteredAt: IsoDateTime | null;
  /** The agreement owner who drafted it (Commercial Finance). */
  ownerId: Id;
  createdAt: IsoDateTime;
  submittedAt: IsoDateTime | null;
  levels: AgreementLevel[];
  /** Routing at submit (agreement.principalApproval through the approval rules). */
  principalApprovalRequired: boolean;
  principalDecision: { outcome: "approved" | "disputed"; reason: string | null; byId: Id; at: IsoDateTime } | null;
  sendBackCount: number;
  /** Routing's explanation at the last submit (UI only, recomputed on read). */
  routingNote: string[];
  terminated: boolean;
  terminateDate: IsoDateTime | null;
  superseded: boolean;
  supersededBy: Id | null;
  documentRef: string | null;
  remarks: string | null;
  terms: AgreementTerm[];
  annexure: AgreementAnnexure[];
}

/** PG Rebate Accrual: agreement × term × period, unique by Accrual_Key. Zero rows are kept for the audit trail. */
export interface RebateAccrual {
  id: Id;
  agreementId: Id;
  termId: Id;
  /** YYYY-MM, YYYY-Qn, YYYY-Hn or YYYY. */
  periodKey: string;
  periodStart: IsoDateTime;
  /** The last day, inclusive. */
  periodEnd: IsoDateTime;
  /** `<agreement>:<term title>:<period key>` (the term id for a band, so each band row has its own). */
  accrualKey: string;
  basis: AccrualBasis;
  /** Sales terms: the period's sales from the simulated ERP sell-in invoices (per Rebate_Base). */
  salesAmount: Aed | null;
  ratePct: number | null;
  amountGross: Aed;
  amountBase: Aed;
  amountTax: Aed;
  fundedBy: FundedBy;
  /** 100 Principal, 0 Distributor, the shared percent when Shared. */
  cofundingPct: number;
  status: AccrualStatus;
  settlementId: Id | null;
  accruedAt: IsoDateTime;
  /** Why it is what it is, in words (the band hit, the months counted). */
  note: string;
}

/** A posting set of a rebate settlement: the existing PG Posting Set shape with its own id (Source Rebate settlement, D129). */
export type RebatePostingSet = PostingSetFields & { id: Id };

/** PG Rebate Settlement: one per agreement × period (Settlement_Key unique). */
export interface RebateSettlement {
  id: Id;
  agreementId: Id;
  principalId: Id;
  customerAccountId: Id;
  legalEntityId: Id;
  periodKey: string;
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** `<agreement>:<period key>`. */
  settlementKey: string;
  accrualIds: Id[];
  totalGross: Aed;
  totalBase: Aed;
  totalTax: Aed;
  /** Σ c × base over the rows (what the principal funds before margin). */
  principalShare: Aed;
  distributorShare: Aed;
  stageCode: RebateStageCode;
  stageEnteredAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  financeComments: string | null;
  reviewedById: Id | null;
  reviewedAt: IsoDateTime | null;
  /** Every attempt, oldest first: a send-back reverses the parked set and the next entry parks a new attempt (D67). */
  postingSets: RebatePostingSet[];
  erpDocNumbers: string | null;
  postedAt: IsoDateTime | null;
  remarks: string | null;
}

export const AGREEMENT_LABELS = {
  stage: {
    "AGR.DRAFT": "Draft", "AGR.L1": "Approval level 1", "AGR.L2": "Approval level 2", "AGR.PRINCIPAL": "Principal approval", "AGR.PRINCIPAL_RET": "Returned by principal",
    "AGR.ACTIVE": "Active", "AGR.EXPIRED": "Expired", "AGR.CLOSED": "Closed"
  } satisfies Record<AgreementStageCode, string>,
  rebateStage: { "REB.FIN": "Finance review", "REB.POST_APPR": "Posting approval", "REB.ERP": "ERP posting", "REB.DONE": "Completed" } satisfies Record<RebateStageCode, string>,
  kind: { new: "New", renewal: "Renewal" } satisfies Record<AgreementKind, string>,
  accountLevel: { chain: "Chain", account: "Account" } satisfies Record<AgreementAccountLevel, string>,
  rebateBase: {
    net_excl_excise: "Net sales excluding excise", net_incl_excise: "Net sales including excise", gross_incl_excise: "Gross revenue including excise", gross_excl_excise: "Gross revenue excluding excise",
    units_incl_free: "Units sold including free goods", units_excl_free: "Units sold excluding free goods"
  } satisfies Record<RebateBase, string>,
  vatBasis: { excluding: "Excluding VAT", including: "Including VAT" } satisfies Record<VatBasis, string>,
  family: {
    visibility: "Visibility and space", rebates: "Rebates and loyalty", data: "Data and participation", listing: "Listing and fees", logistics: "Logistics and channel", events: "Events", advertising: "Advertising"
  } satisfies Record<ElementFamily, string>,
  calcType: { slab: "Slab on sales", fixed: "Fixed annual" } satisfies Record<CalcType, string>,
  fundedBy: { distributor: "Distributor", principal: "Principal", shared: "Shared" } satisfies Record<FundedBy, string>,
  frequency: { monthly: "Monthly", quarterly: "Quarterly", half_yearly: "Half-yearly", yearly: "Yearly", on_actuals: "On actuals" } satisfies Record<RebateFrequency, string>,
  basis: { sales: "Sales", fixed: "Fixed" } satisfies Record<AccrualBasis, string>,
  accrualStatus: { pending: "Pending", in_settlement: "In settlement", settled: "Settled", void: "Void" } satisfies Record<AccrualStatus, string>
} as const;

/** The Kissflow list items behind the app values (PHASE45-FLOWS.md lists; the labels are the items). */
export const AGREEMENT_LIST_VALUES = AGREEMENT_LABELS;
