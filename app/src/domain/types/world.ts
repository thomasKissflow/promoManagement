import type { AgentPolicy, AgentRun, AiConversation, AiOutput, AiSettings, ActivityEntry } from "./agents";
import { CONFIG_COLLECTION_KEYS, type ConfigWorld } from "./config";
import type { Claim, ClaimLine, ClaimPack, CreditNote, Dispute, MatchResult, PaymentConfirmation, Settlement } from "./claims";
import type { RecordKind } from "./common";
import type { ErpInvoice, Evidence, SellOutWeek, StoreReadiness, StoreVisit, TradeTerms } from "./execution";
import type { NextCycleRecommendation, Scorecard } from "./learning";
import type { AuthorityRule, Brand, Category, Mechanic, Policy, Principal, RetailPartner, SeasonalWindow, Sku, Store } from "./master";
import type { EnvelopeRequest, SupportEnvelope, TradeBudget } from "./money";
import type { Person } from "./people";
import type { Promotion, PromotionLine } from "./promotion";
import type { ChangeRequest } from "./change";
import type { Agreement, AgreementElement, RebateAccrual, RebateSettlement } from "./agreement";

/**
 * The whole data world: every collection the services expose. The seed builds one; the demo store holds one. The
 * configuration layer (rebase design v2 §3, ConfigWorld) is part of it since plan T1.3.
 */
export interface World extends ConfigWorld {
  principals: Principal[];
  brands: Brand[];
  categories: Category[];
  skus: Sku[];
  retailPartners: RetailPartner[];
  stores: Store[];
  mechanics: Mechanic[];
  seasonalWindows: SeasonalWindow[];
  authorityRules: AuthorityRule[];
  policies: Policy[];
  agentPolicies: AgentPolicy[];
  people: Person[];
  tradeBudgets: TradeBudget[];
  supportEnvelopes: SupportEnvelope[];
  envelopeRequests: EnvelopeRequest[];
  promotions: Promotion[];
  promotionLines: PromotionLine[];
  tradeTerms: TradeTerms[];
  storeReadiness: StoreReadiness[];
  storeVisits: StoreVisit[];
  evidence: Evidence[];
  sellOut: SellOutWeek[];
  erpInvoices: ErpInvoice[];
  claims: Claim[];
  claimLines: ClaimLine[];
  matchResults: MatchResult[];
  disputes: Dispute[];
  settlements: Settlement[];
  creditNotes: CreditNote[];
  claimPacks: ClaimPack[];
  paymentConfirmations: PaymentConfirmation[];
  scorecards: Scorecard[];
  nextCycleRecommendations: NextCycleRecommendation[];
  agentRuns: AgentRun[];
  aiOutputs: AiOutput[];
  activity: ActivityEntry[];
  aiConversations: AiConversation[];
  aiSettings: AiSettings[];
  /** PG Change Request (rebase Phase 4): revise and cancel requests on trade activities. */
  changeRequests: ChangeRequest[];
  /** PG Trade Agreement with its terms and annexure (rebase Phase 5). */
  agreements: Agreement[];
  /** PG Agreement Element: the catalogue. */
  agreementElements: AgreementElement[];
  /** PG Rebate Accrual: one per agreement × term × period. */
  rebateAccruals: RebateAccrual[];
  /** PG Rebate Settlement: one per agreement × period. */
  rebateSettlements: RebateSettlement[];
}

export type CollectionKey = keyof World;

export const COLLECTION_KEYS = [
  "principals", "brands", "categories", "skus", "retailPartners", "stores", "mechanics", "seasonalWindows", "authorityRules", "policies",
  "agentPolicies", "people", "tradeBudgets", "supportEnvelopes", "envelopeRequests", "promotions", "promotionLines", "tradeTerms",
  "storeReadiness", "storeVisits", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "matchResults", "disputes", "settlements",
  "creditNotes", "claimPacks", "paymentConfirmations", "scorecards", "nextCycleRecommendations", "agentRuns", "aiOutputs", "activity",
  "aiConversations", "aiSettings", "changeRequests", "agreements", "agreementElements", "rebateAccruals", "rebateSettlements", ...CONFIG_COLLECTION_KEYS
] as const satisfies readonly CollectionKey[];

/** Which collection a RecordRef points into. */
export const RECORD_KIND_COLLECTION: Record<RecordKind, CollectionKey> = {
  promotion: "promotions",
  promotionLine: "promotionLines",
  envelope: "supportEnvelopes",
  envelopeRequest: "envelopeRequests",
  tradeTerms: "tradeTerms",
  storeReadiness: "storeReadiness",
  storeVisit: "storeVisits",
  evidence: "evidence",
  claim: "claims",
  claimLine: "claimLines",
  dispute: "disputes",
  settlement: "settlements",
  creditNote: "creditNotes",
  claimPack: "claimPacks",
  scorecard: "scorecards",
  recommendation: "nextCycleRecommendations",
  agentRun: "agentRuns",
  agentPolicy: "agentPolicies",
  aiOutput: "aiOutputs",
  legalEntity: "legalEntities",
  salesUnit: "salesUnits",
  activityType: "activityTypes",
  approvalRule: "approvalRules",
  directoryRow: "approverDirectory",
  delegation: "delegations",
  notificationRule: "notificationRules",
  notification: "notificationLog",
  stageMapRow: "stageMap",
  taxClass: "taxClasses",
  glAccount: "glAccounts",
  postingRule: "postingRules",
  principalMargin: "principalMargins",
  principal: "principals",
  retailPartner: "retailPartners",
  person: "people",
  disputeRoute: "disputeRoutes",
  policySetting: "policySettings",
  agreement: "agreements",
  rebateSettlement: "rebateSettlements"
};
