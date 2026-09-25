// The Kissflow implementation of Services (Phase 6). Reads are served from a World hydrated from the live app
// (hydrate.ts), through the same read module as the demo, so screens get identical shapes. Part 1 wires reads only:
// every write refuses with a clear "not wired yet" ServiceError and changes nothing (part 2 writes Kissflow first,
// then reads back).
import type { World } from "@/domain/types";
import { toDubaiIso } from "@/lib/time";
import { ServiceError, type Services, type ServicesListener } from "../contracts";
import { activityReads, agentReads, claimPackReads, claimReads, disputeReads, envelopeReads, executionReads, learningReads, mastersReads, performanceReads, promotionReads, settlementReads, type WorldReader } from "../reads";
import { summarize } from "../summary";
import { hydrate, type Hydrated, type HydrateProgress } from "./hydrate";
import type { KfTransport } from "./transport";

export type { Hydrated, HydrateProgress } from "./hydrate";
export type { KfTransport, TransportStatus } from "./transport";

/** Every write in the contract, by API: what part 2 wires. */
export const WRITE_METHODS = {
  envelopes: ["createRequest", "submitRequest", "decideRequest"],
  promotions: ["createDraft", "updateDraft", "submit", "setHold", "approveFunds", "approveAuthority", "sendBack", "reject", "advance"],
  execution: ["generateTerms", "sendTerms", "acceptTerms", "confirmReadiness", "recordReceipt", "scheduleVisit", "recordVisit", "logUpdate", "nudgeVisit", "addEvidence", "overrideVerdict"],
  claims: ["ingestDocument", "recordMatch", "decideLine"],
  disputes: ["move", "respond", "attachLetter", "resolve"],
  settlements: ["approve", "markPosted", "reverse"],
  claimPacks: ["draft", "submit", "confirm", "dispute", "recordPayment"],
  learning: ["saveAiOutput", "finaliseScorecard"],
  agents: ["updatePolicy", "logRun", "undo"],
  activity: ["append"]
} as const;

type WriteApi = keyof typeof WRITE_METHODS;

export function notWiredYet(api: string, method: string): ServiceError {
  return new ServiceError("invalid_state", `Saving to Kissflow is not wired yet (${api}.${method}); nothing was changed. Use ?data=demo to try this step on demo data.`);
}

function refusals<A extends WriteApi>(api: A): Record<(typeof WRITE_METHODS)[A][number], () => Promise<never>> {
  return Object.fromEntries(WRITE_METHODS[api].map((m) => [m, () => Promise.reject(notWiredYet(api, m))])) as Record<(typeof WRITE_METHODS)[A][number], () => Promise<never>>;
}

/** Where the Kissflow services came from, for /dev/kf. */
export interface KissflowConnection {
  transport: KfTransport;
  hydrated: Hydrated;
}

export interface KissflowServices extends Services {
  readonly kind: "kissflow";
  /** The latest load (counts, timing, warnings, integrity) and the transport, for /dev/kf. */
  connection(): KissflowConnection;
  /** Re-reads every flow (the session cache still serves sell-out and ERP invoices) and notifies every collection. */
  reload(onProgress?: (p: HydrateProgress) => void): Promise<Hydrated>;
  /** /dev/kf only: a deep copy of the hydrated world. */
  debugWorld(): World;
}

export function createKissflowServices(opts: { transport: KfTransport; hydrated: Hydrated; clock: { now(): number; readonly worldOffsetMs: number } }): KissflowServices {
  let hydrated = opts.hydrated;
  const listeners = new Set<ServicesListener>();
  const store: WorldReader = { world: () => hydrated.world };
  const nowIso = () => toDubaiIso(opts.clock.now());

  async function reload(onProgress?: (p: HydrateProgress) => void): Promise<Hydrated> {
    hydrated = await hydrate(opts.transport, { offsetMs: opts.clock.worldOffsetMs, onProgress });
    const all = Object.keys(hydrated.world) as Array<keyof World>;
    listeners.forEach((l) => l({ collections: all }));
    return hydrated;
  }

  return {
    kind: "kissflow",
    masters: mastersReads(store),
    envelopes: { ...envelopeReads(store), ...refusals("envelopes") },
    promotions: { ...promotionReads(store), ...refusals("promotions") },
    execution: { ...executionReads(store), ...refusals("execution") },
    performance: performanceReads(store),
    claims: { ...claimReads(store), ...refusals("claims") },
    disputes: { ...disputeReads(store), ...refusals("disputes") },
    settlements: { ...settlementReads(store), ...refusals("settlements") },
    claimPacks: { ...claimPackReads(store), ...refusals("claimPacks") },
    learning: { ...learningReads(store), ...refusals("learning") },
    agents: { ...agentReads(store), ...refusals("agents") },
    activity: { ...activityReads(store), ...refusals("activity") },
    summary: async (scope) => summarize(hydrated.world, nowIso(), scope),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Reset on Kissflow data never deletes anything: it re-reads the live app.
    reset: async () => {
      await reload();
    },
    connection: () => ({ transport: opts.transport, hydrated }),
    reload,
    debugWorld: () => structuredClone(hydrated.world)
  };
}
