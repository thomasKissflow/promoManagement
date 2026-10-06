// Assembles the seed world once. Callers always get a fresh deep copy, so no one can mutate the seed.
import type { World } from "@/domain/types";
import { activity, agentRuns } from "./agents";
import { claimLines, claims, matchResults } from "./claims";
import { buildSeedConfig } from "./config";
import { evidence, storeReadiness, storeVisits, tradeTerms } from "./execution";
import { aiOutputs, nextCycleRecommendations, scorecards } from "./learning";
import { agentPolicies, aiSettings, authorityRules, brands, categories, mechanics, policies, principals, seasonalWindows, skus } from "./masters";
import { envelopeRequests, supportEnvelopes, tradeBudgets } from "./money";
import { retailPartners, stores } from "./partners";
import { people } from "./people";
import { promotionLines, promotions } from "./promotions";
import { erpInvoices, sellOut } from "./sellout";
import { claimPacks, creditNotes, disputes, paymentConfirmations, settlements } from "./settlements";
import { applySliceS3 } from "./sliceS3";
import { withDecisionRows } from "./decisionRows";
import { withStageEntryRows } from "./stageEntries";

const S2_WORLD: World = {
  principals, brands, categories, skus, retailPartners, stores, mechanics, seasonalWindows, authorityRules, policies, agentPolicies, people,
  tradeBudgets, supportEnvelopes, envelopeRequests, promotions, promotionLines, tradeTerms, storeReadiness, storeVisits, evidence, sellOut,
  erpInvoices, claims, claimLines, matchResults, disputes, settlements, creditNotes, claimPacks, paymentConfirmations, scorecards,
  nextCycleRecommendations, agentRuns, aiOutputs, activity, aiConversations: [], aiSettings,
  // The configuration layer (rebase design v2 §3): generic defaults, Governed preset active.
  ...buildSeedConfig()
};

/** Slice S3 (rebase Phase 3) on a copy of the S2 world, so the per-module seed arrays stay as authored. */
const SEED_WORLD: World = (() => {
  const w = structuredClone(S2_WORLD);
  applySliceS3(w);
  // Controller note 1: one moving row at every stageEnteredAt, so the live reader reads what Rehearsal holds.
  withStageEntryRows(w);
  // Close fix (regress-02, live-01): the seeded level and principal decisions get their activity rows, so a resubmit
  // keeps them on record and live reads their instants.
  withDecisionRows(w);
  return w;
})();

/** Slice S2 as it stands live before Phase 3 (kf:rebase seed-s3 --fake seeds the simulated Kissflow with it). */
export function buildS2World(): World {
  return structuredClone(S2_WORLD);
}

/** The deterministic seed world, authored around DEMO_DESIGN_NOW (not yet shifted to today). */
export function buildSeedWorld(): World {
  return structuredClone(SEED_WORLD);
}
