export * from "./common";
export * from "./master";
export * from "./people";
export * from "./money";
export * from "./promotion";
export * from "./execution";
export * from "./claims";
export * from "./learning";
export * from "./agents";
export * from "./world";
export * from "./config";
export * from "./activity";
export * from "./deduction";
export * from "./posting";
export * from "./change";
export * from "./agreement";

/**
 * Every entity in the domain IR (runs/promotion-governance/app-spec.json#domain.entities) → where it lives here.
 * "derived:" entries are computed by the 2C engines and deliberately not stored.
 */
export const ENTITY_TYPES: Record<string, string> = {
  Principal: "Principal",
  Brand: "Brand",
  Category: "Category",
  SKU: "Sku",
  "Retail Partner": "RetailPartner",
  Store: "Store",
  Mechanic: "Mechanic",
  "Seasonal Window": "SeasonalWindow",
  "Authority Matrix": "AuthorityRule",
  "Tolerances & Policies": "Policy + AgentPolicy",
  "Trade Budget": "TradeBudget",
  "Support Envelope": "SupportEnvelope",
  "Commitment (derived)": "derived: envelope engine (2C) from Promotion + COMMITTING_STATUSES",
  Promotion: "Promotion",
  "Promotion Line": "PromotionLine",
  "Trade Terms": "TradeTerms",
  "Store Readiness": "StoreReadiness",
  "Store Execution (Visit)": "StoreVisit",
  Evidence: "Evidence",
  "Deduction / Claim (downstream)": "Claim + Claim.deduction (PG Deduction, rebase Phase 3)",
  "Claim Line": "ClaimLine + ClaimLine.match",
  "Match Result": "MatchResult",
  Dispute: "Dispute + Dispute.route",
  Settlement: "Settlement + Settlement.postingSet (PG Posting Set and its PG Posting Lines) + CreditNote",
  "Claim Pack (upstream)": "ClaimPack",
  "Payment Confirmation": "PaymentConfirmation",
  "Performance Actuals": "SellOutWeek + ErpInvoice",
  "Effectiveness Scorecard": "Scorecard",
  "Next-Cycle Recommendation": "NextCycleRecommendation",
  "Agent Run": "AgentRun",
  "AI Conversation": "AiConversation",
  "AI Settings": "AiSettings"
};
