// Assembles the configuration seed once (design v2 §3). Callers always get a fresh deep copy.
// It sits beside the seed World until the services serve these collections (plan T1.3).
import type { ConfigWorld } from "@/domain/types";
import { approvalRules, approverDirectory, delegations } from "./approvals";
import { activityTypes, legalEntities, salesUnits, taxClasses } from "./configOrg";
import { glAccounts, postingRules, principalMargins } from "./finance";
import { disputeRoutes, notificationRules } from "./notifications";
import { policySettings } from "./policySettings";
import { stageMap } from "./stageMap";

const SEED_CONFIG: ConfigWorld = {
  legalEntities, salesUnits, activityTypes, approvalRules, approverDirectory, delegations, notificationRules, notificationLog: [], stageMap, taxClasses,
  glAccounts, postingRules, principalMargins, disputeRoutes, policySettings
};

/** The deterministic configuration seed (generic defaults; Governed preset active). */
export function buildSeedConfig(): ConfigWorld {
  return structuredClone(SEED_CONFIG);
}
