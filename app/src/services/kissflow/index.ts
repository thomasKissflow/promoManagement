// The Kissflow implementation of Services (Phase 6). Reads are served from a World hydrated from the live app
// (hydrate.ts), through the same read module as the demo, so screens get identical shapes. Writes run the same rules
// as the demo (the shared write modules) against a draft World; writer.ts saves the change to Kissflow first, reads it
// back, and only then does the draft become the World the screens read (BR14: one PG Activity Log row per write).
import type { CollectionKey, World } from "@/domain/types";
import { toDubaiIso } from "@/lib/time";
import { integrityErrors } from "@/seed/integrity";
import { ServiceError, type Services, type ServicesListener } from "../contracts";
import { keepStagesInStep, type WriteStore } from "../demo/store";
import { activityWrites, agentWrites, learningWrites } from "../demo/writes-agents";
import { configWrites } from "../demo/writes-config";
import { mastersWrites } from "../demo/writes-masters";
import { executionWrites } from "../demo/writes-field";
import { claimPackWrites, claimWrites, disputeWrites, settlementWrites } from "../demo/writes-money";
import { tradeActivityWrites } from "../demo/writes-activity";
import { deductionWrites } from "../demo/writes-deduction";
import { agreementWrites } from "../demo/writes-agreement";
import { envelopeWrites, promotionWrites } from "../demo/writes-plan";
import { agreementReads, activityReads, agentReads, claimPackReads, claimReads, configReads, disputeReads, envelopeReads, executionReads, learningReads, mastersReads, performanceReads, promotionReads, settlementReads, tradeActivityReads } from "../reads";
import { summarize } from "../summary";
import { hydrate, type Hydrated, type HydrateProgress } from "./hydrate";
import type { KfTransport } from "./transport";
import { persistChange, type PersistReport } from "./writer";

export type { Hydrated, HydrateProgress } from "./hydrate";
export type { KfTransport, TransportStatus } from "./transport";

/** Every write in the contract, by API (94): each is saved to Kissflow by writer.ts. */
export const WRITE_METHODS = {
  masters: ["update"],
  envelopes: ["createRequest", "submitRequest", "decideRequest"],
  promotions: ["createDraft", "updateDraft", "setHold"],
  tradeActivities: [
    "create", "update", "submit", "approve", "sendBack", "escalate", "principalDecide", "confirm", "hold", "resume", "accept", "confirmReady", "withdraw", "retire",
    "submitProof", "markProofOverdue", "financeDecide", "reworkProof", "reworkMasterData", "financeReturn", "reapprove", "parkPosting", "approvePosting", "completeErp", "principalAccept",
    "principalDispute", "disputeRespond", "closeReview", "raiseChange", "submitChange", "applyChange", "cancelDecide"
  ],
  execution: ["generateTerms", "sendTerms", "acceptTerms", "confirmReadiness", "recordReceipt", "scheduleVisit", "recordVisit", "logUpdate", "nudgeVisit", "addEvidence", "overrideVerdict"],
  claims: ["ingestDocument", "recordMatch", "decideLine", "intakeDeduction", "matchDeduction", "closeDeduction", "linkDeduction", "applyLink", "routeToClaim", "claimDeduction", "decideWriteOff"],
  disputes: ["move", "respond", "attachLetter", "resolve"],
  settlements: ["approve", "markPosted", "reverse"],
  claimPacks: ["draft", "submit", "confirm", "dispute", "recordPayment"],
  learning: ["saveAiOutput", "finaliseScorecard"],
  agents: ["updatePolicy", "logRun", "undo"],
  activity: ["append"],
  config: ["save", "retire", "restore", "setPolicy", "logNotifications"],
  agreements: ["create", "submit", "approve", "sendBack", "principalDecide", "terminate", "runAccruer", "reviewSettlement", "decideSettlement", "completeSettlement"]
} as const;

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
  /**
   * The background read after opening from this browser's copy: swaps in the fresh load only when every flow read and
   * no write ran meanwhile (a write already holds the newer state). Resolves whether it swapped.
   */
  refresh(): Promise<boolean>;
  /** /dev/kf: the last writes (what each sent to Kissflow, what waits for a later step, or why it was refused). */
  writeLog(): WriteLog[];
  /** /dev/kf only: a deep copy of the hydrated world. */
  debugWorld(): World;
}

/** The last writes, newest last, for /dev/kf: what each one sent and what waits for a later step. */
export interface WriteLog {
  at: string;
  collections: CollectionKey[];
  ok: boolean;
  report?: PersistReport;
  error?: string;
}

/**
 * New activity rows take numbers above every row Kissflow holds, the [TEST] and [RETIRED] rows the world leaves out
 * included (live-03, D118): the shared writes number from the rows they see, so a row they add at or below the floor is
 * renumbered from the floor up (in place, in order). Nothing else refers to a row added in the same write.
 */
export function renumberNewActivity(before: World["activity"], after: World["activity"], floor: number): void {
  const old = new Set(before.map((a) => a.id));
  const added = after.filter((a) => !old.has(a.id));
  const num = (id: string) => Number(/^ACT-(\d+)$/.exec(id)?.[1] ?? 0);
  if (added.length === 0 || added.every((a) => num(a.id) > floor)) return;
  let n = Math.max(floor, ...before.map((a) => num(a.id)));
  for (const a of added) a.id = `ACT-${String(++n).padStart(4, "0")}`;
}

export function createKissflowServices(opts: {
  transport: KfTransport;
  hydrated: Hydrated;
  clock: { now(): number; readonly worldOffsetMs: number };
  /** Each new state (a saved write, a reload, a refresh): the boot keeps it as this browser's copy. */
  onHydrated?: (h: Hydrated) => void;
}): KissflowServices {
  let hydrated = opts.hydrated;
  let writeSeq = 0;
  const listeners = new Set<ServicesListener>();
  const nowIso = () => toDubaiIso(opts.clock.now());
  const writes: WriteLog[] = [];
  const emit = (collections: CollectionKey[]) => listeners.forEach((l) => l({ collections }));
  let queue: Promise<unknown> = Promise.resolve();

  const store: WriteStore = {
    world: () => hydrated.world,
    nowIso,
    // One write at a time: each starts from the World the previous one left.
    write<T>(collections: CollectionKey[], fn: (w: World) => T): Promise<T> {
      const run = async (): Promise<T> => {
        const touched = [...new Set<CollectionKey>([...collections, "activity"])];
        const before = hydrated.world;
        const draft = { ...before } as World;
        for (const k of touched) (draft as unknown as Record<string, unknown>)[k] = structuredClone(before[k]);
        const result = fn(draft); // the shared rules: a refusal throws here and nothing is sent
        renumberNewActivity(before.activity, draft.activity, hydrated.activityIdFloor ?? 0);
        if (touched.includes("promotions")) keepStagesInStep(draft, nowIso());
        // The integrity check on the would-be world. While seeding is partial Kissflow may already hold a broken
        // record (hydrated.integrity): only a problem this write would add refuses it.
        const draftErrors = integrityErrors(draft);
        const known = new Set(hydrated.integrity);
        const broken = draftErrors.filter((e) => !known.has(e));
        if (broken.length > 0) throw new ServiceError("invalid_input", `This change was not saved: ${broken[0]}.`);
        const log: WriteLog = { at: new Date(opts.clock.now()).toISOString(), collections: touched, ok: false };
        writes.push(log);
        if (writes.length > 30) writes.shift();
        try {
          log.report = await persistChange({ transport: opts.transport, ids: hydrated.ids, offsetMs: hydrated.offsetMs, sessionUserId: opts.transport.status().user?.id ?? null }, before, draft, touched);
          log.ok = true;
        } catch (e) {
          log.error = e instanceof Error ? e.message : String(e);
          throw e;
        }
        hydrated = { ...hydrated, world: draft, integrity: draftErrors };
        writeSeq += 1;
        opts.onHydrated?.(hydrated);
        emit(touched);
        return result;
      };
      const p = queue.then(run, run);
      queue = p.catch(() => undefined);
      return p;
    }
  };

  async function reload(onProgress?: (p: HydrateProgress) => void): Promise<Hydrated> {
    hydrated = await hydrate(opts.transport, { offsetMs: opts.clock.worldOffsetMs, onProgress });
    opts.onHydrated?.(hydrated);
    emit(Object.keys(hydrated.world) as CollectionKey[]);
    return hydrated;
  }

  async function refresh(): Promise<boolean> {
    const seq = writeSeq;
    const next = await hydrate(opts.transport, { offsetMs: opts.clock.worldOffsetMs });
    if (seq !== writeSeq || next.flows.some((f) => f.state === "failed")) return false;
    hydrated = next;
    opts.onHydrated?.(hydrated);
    emit(Object.keys(hydrated.world) as CollectionKey[]);
    return true;
  }

  return {
    kind: "kissflow",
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
    writeLog: () => [...writes],
    reload,
    refresh,
    debugWorld: () => structuredClone(hydrated.world)
  };
}
