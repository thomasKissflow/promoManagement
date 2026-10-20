// Query keys are [root, ...params]. After a write, only the roots fed by the changed collections are refetched.
import type { CollectionKey } from "@/domain/types";

export type QueryRoot = "masters" | "envelopes" | "promotions" | "execution" | "performance" | "claims" | "disputes" | "settlements" | "claimPacks" | "learning" | "agents" | "activity" | "config" | "agreements" | "summary";

const ROOT_OF: Record<CollectionKey, QueryRoot> = {
  principals: "masters", brands: "masters", categories: "masters", skus: "masters", retailPartners: "masters", stores: "masters", mechanics: "masters",
  seasonalWindows: "masters", authorityRules: "masters", policies: "masters", people: "masters",
  agentPolicies: "agents", agentRuns: "agents",
  tradeBudgets: "envelopes", supportEnvelopes: "envelopes", envelopeRequests: "envelopes",
  promotions: "promotions", promotionLines: "promotions", changeRequests: "promotions",
  tradeTerms: "execution", storeReadiness: "execution", storeVisits: "execution", evidence: "execution",
  sellOut: "performance", erpInvoices: "performance",
  claims: "claims", claimLines: "claims", matchResults: "claims",
  disputes: "disputes",
  settlements: "settlements", creditNotes: "settlements",
  claimPacks: "claimPacks", paymentConfirmations: "claimPacks",
  scorecards: "learning", nextCycleRecommendations: "learning", aiOutputs: "learning", aiConversations: "learning", aiSettings: "learning",
  activity: "activity",
  agreements: "agreements", agreementElements: "agreements", rebateAccruals: "agreements", rebateSettlements: "agreements",
  legalEntities: "config", salesUnits: "config", activityTypes: "config", approvalRules: "config", approverDirectory: "config", delegations: "config", notificationRules: "config",
  notificationLog: "config", stageMap: "config", taxClasses: "config", glAccounts: "config", postingRules: "config", principalMargins: "config", disputeRoutes: "config", policySettings: "config"
};

/** Roots to invalidate after a write. The summary depends on almost everything, so it is always included. */
export function rootsFor(collections: CollectionKey[]): QueryRoot[] {
  return [...new Set<QueryRoot>([...collections.map((c) => ROOT_OF[c]), "summary"])];
}
