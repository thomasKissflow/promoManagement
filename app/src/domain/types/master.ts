import type { Aed, Id, IsoDateTime } from "./common";
import type { CustomerGroup, OutletClass } from "./config";

export interface Principal {
  id: Id;
  name: string;
  market: string;
  /** Person id of the principal's trade contact. */
  contactId: Id;
  reportingExpectation: string;
  // Rebase fields (design v2 §2.1 row 33, §3.7). Optional until the services map them (plan T1.3); engines default them.
  /** ISO country; Local when it equals the entity's country, otherwise Foreign (posting rules). Default: the entity's. */
  originCountry?: string;
  /** The principal acts in the workspace (principal steps run). Default true. */
  workspaceAccess?: boolean;
  /** Supplier account in the ERP (neutral placeholder). */
  supplierAccount?: string | null;
  /** Fund account for fund draws; null = none (fund check NA). */
  fundAccount?: string | null;
  /** Principal tax applies to recovery debit notes. Default true. */
  taxApplicable?: boolean;
  /** Where the principal's early agreement sits (D26). Default post-approval. */
  checkpoint?: "pre_plan" | "post_approval" | "both";
  claimPackCadence?: "per_activity" | "monthly" | "both";
}

export interface Brand {
  id: Id;
  name: string;
  principalId: Id;
  categoryId: Id;
  /** A delisted brand cannot go on a new activity line. Default false. */
  delisted?: boolean;
  /** Default tax class code when the SKU has none for the entity country. */
  taxClass?: string;
}

export interface Category {
  id: Id;
  name: string;
  parentId: Id | null;
}

export interface Sku {
  id: Id;
  code: string;
  /** Fictional 13-digit barcode. */
  barcode: string;
  name: string;
  brandId: Id;
  categoryId: Id;
  uom: "case";
  unitsPerCase: number;
  /** AED per case. */
  listPrice: Aed;
  /** AED per case: the free-goods claim basis. */
  unitCost: Aed;
  /** Tax class code per ISO country (the article master's class per country). */
  taxClassByCountry?: Record<string, string>;
}

export type PartnerFormat = "hypermarket" | "supermarket" | "cash_and_carry";
export type ClaimFormat = "pdf_deduction_note" | "excel_claim" | "scanned_image";
export type PartnerTier = "strategic" | "key" | "standard";

export interface RetailPartner {
  id: Id;
  name: string;
  group: string;
  format: PartnerFormat;
  claimFormat: ClaimFormat;
  tier: PartnerTier;
  contactId: Id;
  // Customer Account fields (design v2 §2.1 row 32, §3.7). Optional until the services map them (plan T1.3).
  legalEntityId?: Id;
  salesUnitId?: Id;
  customerGroup?: CustomerGroup;
  outletClass?: OutletClass;
  /** The chain this account belongs to; null = an account with no chain. */
  chainCode?: string | null;
  /** Optional at chain level (interim settlement account, neutral placeholder). */
  settlementAccount?: string | null;
  /** ISO country of the customer (customer-document posting rule). */
  originCountry?: string;
  /** Portal: the customer accepts in the app; offline: the distributor records it. */
  engagement?: "portal" | "offline";
}

export type StoreTier = "A" | "B" | "C";

export interface Store {
  id: Id;
  partnerId: Id;
  name: string;
  city: string;
  lat: number;
  lng: number;
  channel: PartnerFormat;
  tier: StoreTier;
}

/** How a mechanic's claim is calculated (BR13). The maths itself lives in the 2C claim-calc engine. */
export type ClaimFormula =
  | "units_x_unit_rate"
  | "free_units_x_unit_cost"
  | "units_above_threshold_x_rate"
  | "fee_x_store_weeks"
  | "fee_x_sku_stores"
  | "fixed_fee"
  | "sessions_x_cost"
  | "spend_x_coop_rate";

export interface ClaimCalcRule {
  formula: ClaimFormula;
  description: string;
  /** What a line's quantity counts, e.g. "cases" or "store-weeks". */
  qtyUnit: string;
  /** Allowed claimed-vs-calculated variance as a fraction, e.g. 0.02. */
  tolerancePct: number;
  /** The proof the evidence gate expects for this mechanic. */
  evidence: "photo" | "sell_out" | "erp_invoice" | "document";
}

export interface Mechanic {
  id: Id;
  name: string;
  shortName: string;
  claimRule: ClaimCalcRule;
}

export interface SeasonalWindow {
  id: Id;
  name: string;
  kind: "religious" | "national" | "retail" | "school" | "season";
  start: IsoDateTime;
  end: IsoDateTime;
  /** True when the dates are an estimate (the lunar calendar is confirmed by the calendar integration later). */
  approximate: boolean;
}

export type ApprovalStep = "funds" | "authority";

/** One row of the authority matrix (BR3): amount × mechanic × account tier → steps and approver level. */
export interface AuthorityRule {
  id: Id;
  minAmount: Aed;
  /** Inclusive; null = no upper bound. */
  maxAmount: Aed | null;
  /** Empty = any mechanic. */
  mechanicIds: Id[];
  /** Empty = any tier. */
  partnerTiers: PartnerTier[];
  steps: ApprovalStep[];
  /** 0 = no authority step; 1 = Head of Sales; 2 = General Manager. */
  approverLevel: 0 | 1 | 2;
  label: string;
}

/** Tolerances and guard rails (BR6, BR9, BR10, BR12, BR13). One record. */
export interface Policy {
  id: Id;
  claimTolerancePct: number;
  evidenceCoverageThreshold: number;
  straightThroughConfidence: number;
  straightThroughValueLimit: Aed;
  intakeConfidenceMin: number;
  disputeSlaDays: number;
  envelopeWarnPct: number;
  envelopeHoldPct: number;
  geofenceRadiusM: number;
  readinessReminderHours: number;
  evidenceChaseDaysBefore: number;
}
