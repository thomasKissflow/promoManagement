// The demo implementation of Services: the seed world in memory, shifted to today, saved to localStorage.
import type { World } from "@/domain/types";
import { browserStore, type KeyValueStore } from "@/lib/storage";
import type { Services } from "../contracts";
import { summarize } from "../summary";
import { agreementReads, activityReads, agentReads, claimPackReads, claimReads, configReads, disputeReads, envelopeReads, executionReads, learningReads, mastersReads, performanceReads, promotionReads, settlementReads, tradeActivityReads } from "../reads";
import { createDemoStore } from "./store";
import { activityWrites, agentWrites, learningWrites } from "./writes-agents";
import { configWrites } from "./writes-config";
import { mastersWrites } from "./writes-masters";
import { executionWrites } from "./writes-field";
import { claimPackWrites, claimWrites, disputeWrites, settlementWrites } from "./writes-money";
import { tradeActivityWrites } from "./writes-activity";
import { deductionWrites } from "./writes-deduction";
import { agreementWrites } from "./writes-agreement";
import { envelopeWrites, promotionWrites } from "./writes-plan";

/** The two things the demo services need from the demo clock. */
export interface ServicesClock {
  now(): number;
  readonly worldOffsetMs: number;
}

export interface DemoServices extends Services {
  /** Tests and /dev/data only: a deep copy of the whole live world. */
  debugWorld(): World;
}

export function createDemoServices(opts: { clock: ServicesClock; storage?: KeyValueStore }): DemoServices {
  const store = createDemoStore({ storage: opts.storage ?? browserStore, offsetMs: opts.clock.worldOffsetMs, now: () => opts.clock.now() });
  return {
    kind: "demo",
    masters: { ...mastersReads(store), ...mastersWrites(store) },
    envelopes: { ...envelopeReads(store), ...envelopeWrites(store) },
    promotions: { ...promotionReads(store), ...promotionWrites(store) },
    tradeActivities: { ...tradeActivityReads(store), ...tradeActivityWrites(store) },
    execution: { ...executionReads(store), ...executionWrites(store) },
    performance: performanceReads(store),
    claims: { ...claimReads(store), ...claimWrites(store), ...deductionWrites(store) },
    disputes: { ...disputeReads(store), ...disputeWrites(store) },
    settlements: { ...settlementReads(store), ...settlementWrites(store) },
    claimPacks: { ...claimPackReads(store), ...claimPackWrites(store) },
    learning: { ...learningReads(store), ...learningWrites(store) },
    agents: { ...agentReads(store), ...agentWrites(store) },
    activity: { ...activityReads(store), ...activityWrites(store) },
    config: { ...configReads(store), ...configWrites(store) },
    agreements: { ...agreementReads(store), ...agreementWrites(store) },
    summary: async (scope) => summarize(store.world(), store.nowIso(), scope),
    subscribe: (listener) => store.subscribe(listener),
    reset: async () => store.reset(),
    debugWorld: () => structuredClone(store.world())
  };
}
