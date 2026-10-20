// Whole collections read through the Services contract, for screens that hand Pick<World, …> slices to the 2C
// engines (plan 2C, notes G). Only the contract is used, so the Kissflow implementation (Phase 6) serves it too.
import type { CollectionKey, World } from "@/domain/types";
import type { Services } from "./contracts";
import type { QueryRoot } from "./queryKeys";

/** Collections a screen can read whole. AI conversations and AI settings are not screen data. */
export type ReadableKey = Exclude<CollectionKey, "aiConversations" | "aiSettings">;

type Reader = { [K in ReadableKey]: (s: Services) => Promise<World[K]> };

export const READ_COLLECTION: Reader = {
  principals: (s) => s.masters.principals(),
  brands: (s) => s.masters.brands(),
  categories: (s) => s.masters.categories(),
  skus: (s) => s.masters.skus(),
  retailPartners: (s) => s.masters.retailPartners(),
  stores: (s) => s.masters.stores(),
  mechanics: (s) => s.masters.mechanics(),
  seasonalWindows: (s) => s.masters.seasonalWindows(),
  authorityRules: (s) => s.masters.authorityRules(),
  policies: async (s) => [await s.masters.policy()],
  agentPolicies: (s) => s.agents.policies(),
  people: (s) => s.masters.people(),
  tradeBudgets: (s) => s.envelopes.budgets(),
  supportEnvelopes: (s) => s.envelopes.list(),
  envelopeRequests: (s) => s.envelopes.requests(),
  promotions: (s) => s.promotions.list(),
  // The contract reads lines per promotion; reads may run in parallel (the sequential rule is for writes).
  changeRequests: (s) => s.tradeActivities.changeRequests(),
  agreements: (s) => s.agreements.list(),
  agreementElements: (s) => s.agreements.elements(),
  rebateAccruals: (s) => s.agreements.accruals(),
  rebateSettlements: (s) => s.agreements.settlements(),
  promotionLines: async (s) => (await Promise.all((await s.promotions.list()).map((p) => s.promotions.lines(p.id)))).flat(),
  tradeTerms: (s) => s.execution.terms(),
  storeReadiness: (s) => s.execution.readiness(),
  storeVisits: (s) => s.execution.visits(),
  evidence: (s) => s.execution.evidence(),
  sellOut: (s) => s.performance.sellOut({}),
  erpInvoices: (s) => s.performance.erpInvoices(),
  claims: (s) => s.claims.list(),
  claimLines: (s) => s.claims.lines({}),
  matchResults: (s) => s.claims.matchResults({}),
  disputes: (s) => s.disputes.list(),
  settlements: (s) => s.settlements.list(),
  creditNotes: (s) => s.settlements.creditNotes(),
  claimPacks: (s) => s.claimPacks.list(),
  paymentConfirmations: (s) => s.claimPacks.payments(),
  scorecards: (s) => s.learning.scorecards(),
  nextCycleRecommendations: (s) => s.learning.recommendations(),
  agentRuns: (s) => s.agents.runs(),
  aiOutputs: (s) => s.learning.aiOutputs(),
  activity: (s) => s.activity.list(),
  // The configuration layer (rebase T1.3): every row, retired ones included.
  legalEntities: (s) => s.config.list("legalEntities"),
  salesUnits: (s) => s.config.list("salesUnits"),
  activityTypes: (s) => s.config.list("activityTypes"),
  approvalRules: (s) => s.config.list("approvalRules"),
  approverDirectory: (s) => s.config.list("approverDirectory"),
  delegations: (s) => s.config.list("delegations"),
  notificationRules: (s) => s.config.list("notificationRules"),
  notificationLog: (s) => s.config.list("notificationLog"),
  stageMap: (s) => s.config.list("stageMap"),
  taxClasses: (s) => s.config.list("taxClasses"),
  glAccounts: (s) => s.config.list("glAccounts"),
  postingRules: (s) => s.config.list("postingRules"),
  principalMargins: (s) => s.config.list("principalMargins"),
  disputeRoutes: (s) => s.config.list("disputeRoutes"),
  policySettings: (s) => s.config.list("policySettings")
};

export function readCollection<K extends ReadableKey>(s: Services, key: K): Promise<World[K]> {
  return READ_COLLECTION[key](s) as Promise<World[K]>;
}

/**
 * Screen slices feed engines that read several collections at once, so they live under the root that every services
 * write invalidates (rootsFor always adds "summary"): an engine-derived number is never stale after a write.
 */
export const SLICE_ROOT = "summary" satisfies QueryRoot;

export function sliceQueryKey<K extends ReadableKey>(key: K): readonly [typeof SLICE_ROOT, "world", K] {
  return [SLICE_ROOT, "world", key];
}
