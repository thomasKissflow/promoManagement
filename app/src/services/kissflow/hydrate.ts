// Loads the live Kissflow app into a World: every flow (pages of 200), with per-flow progress and honest per-flow
// errors, then the inverse mapping, then the same whole-day world offset the demo applies, so the design-date world
// Kissflow holds shows as today. Sell-out and ERP invoices are read once per browser session and cached.
import type { World } from "@/domain/types";
import { integrityErrors } from "@/seed/integrity";
import { shiftWorld } from "@/seed/shift";
import { FLOW_LIST, type FlowDef, type FlowKey } from "./flows";
import { inverse, type KfIdMap, type RawFlows } from "./inverse";
import { describeError, KfCallError, type KfRow, type KfTransport } from "./transport";

export const PAGE_SIZE = 200;

export type FlowLoadState = "waiting" | "loading" | "done" | "cached" | "restricted" | "failed";

export interface FlowLoad {
  key: FlowKey;
  name: string;
  flowId: string;
  state: FlowLoadState;
  rows: number;
  ms: number | null;
  error: string | null;
}

export interface HydrateProgress {
  flows: FlowLoad[];
}

export interface Hydrated {
  /** Shifted onto today's calendar (the demo's whole-day offset). */
  world: World;
  ids: KfIdMap;
  flows: FlowLoad[];
  /** Inverse-mapping warnings: rows skipped, names or references that did not resolve. */
  warnings: string[];
  /** integrityErrors() of the hydrated world (target 0 once seeding completes). */
  integrity: string[];
  offsetMs: number;
  /** Wall time of the whole load, in ms. */
  ms: number;
  loadedAt: string;
  /** The highest ACT number Kissflow holds, left-out [TEST] / [RETIRED] rows included (live-03); absent on an old copy. */
  activityIdFloor?: number;
}

/** The session cache for the large simulated series: in memory, mirrored to sessionStorage when it fits. */
export interface SeriesCache {
  get(flowId: string): KfRow[] | undefined;
  set(flowId: string, rows: KfRow[]): void;
}

const memory = new Map<string, KfRow[]>();
const SESSION_KEY = (flowId: string) => `pg.kf.series.${flowId}`;

export const sessionSeriesCache: SeriesCache = {
  get(flowId) {
    const hit = memory.get(flowId);
    if (hit !== undefined) return hit;
    try {
      const raw = globalThis.sessionStorage?.getItem(SESSION_KEY(flowId));
      if (raw === null || raw === undefined) return undefined;
      const rows = JSON.parse(raw) as KfRow[];
      memory.set(flowId, rows);
      return rows;
    } catch {
      return undefined;
    }
  },
  set(flowId, rows) {
    memory.set(flowId, rows);
    try {
      globalThis.sessionStorage?.setItem(SESSION_KEY(flowId), JSON.stringify(rows));
    } catch {
      // Over the storage quota or no storage: the in-memory copy still serves this page's session.
    }
  }
};

/** A cache that never hits (the live check always reads everything). */
export const noSeriesCache: SeriesCache = { get: () => undefined, set: () => undefined };

/** Kissflow refusing a read for this session's role (401/403, or a PermissionDenied type or message). */
export function isPermissionRefusal(e: unknown): boolean {
  if (e instanceof KfCallError && (e.status === 401 || e.status === 403 || /PermissionDenied/i.test(e.type ?? ""))) return true;
  return /\b40[13]\b|permission ?denied|not authori[sz]ed|forbidden|do(?:es)? not have (?:the )?permission/i.test(describeError(e));
}

export async function hydrate(
  transport: KfTransport,
  opts: { offsetMs: number; onProgress?: (p: HydrateProgress) => void; cache?: SeriesCache; lanes?: number; flows?: readonly FlowDef[]; now?: () => number; includeTest?: boolean; keepRetiredLegacyClaims?: boolean }
): Promise<Hydrated> {
  const now = opts.now ?? (() => Date.now());
  const started = now();
  const flows = opts.flows ?? FLOW_LIST;
  const cache = opts.cache ?? sessionSeriesCache;
  const loads: FlowLoad[] = flows.map((f) => ({ key: f.key, name: f.name, flowId: f.id, state: "waiting", rows: 0, ms: null, error: null }));
  const emit = () => opts.onProgress?.({ flows: loads.map((l) => ({ ...l })) });
  const raw: RawFlows = {};
  emit();

  async function load(i: number): Promise<void> {
    const flow = flows[i] as FlowDef, l = loads[i] as FlowLoad;
    const t = now();
    const cached = flow.sessionCached ? cache.get(flow.id) : undefined;
    if (cached !== undefined) {
      raw[flow.key] = cached;
      Object.assign(l, { state: "cached", rows: cached.length, ms: 0 });
      emit();
      return;
    }
    l.state = "loading";
    emit();
    try {
      const rows = await transport.listAll(flow, {
        pageSize: PAGE_SIZE,
        onPage: (n) => {
          l.rows = n;
          emit();
        }
      });
      raw[flow.key] = rows;
      if (flow.sessionCached && rows.length > 0) cache.set(flow.id, rows);
      Object.assign(l, { state: "done", rows: rows.length, ms: now() - t });
    } catch (e) {
      if (flow.restrictedOk === true && isPermissionRefusal(e)) {
        raw[flow.key] = [];
        Object.assign(l, { state: "restricted", rows: 0, ms: now() - t, error: describeError(e) });
      } else Object.assign(l, { state: "failed", ms: now() - t, error: describeError(e) });
    }
    emit();
  }

  // A few lanes: fast, and still gentle with the tenant's rate limit.
  let next = 0;
  const lanes = Math.max(1, opts.lanes ?? 5);
  await Promise.all(Array.from({ length: Math.min(lanes, flows.length) }, async () => {
    while (next < flows.length) await load(next++);
  }));

  const { world, ids, warnings, activityIdFloor } = inverse(raw, { includeTest: opts.includeTest, keepRetiredLegacyClaims: opts.keepRetiredLegacyClaims });
  const shifted = shiftWorld(world, opts.offsetMs);
  return { world: shifted, ids, flows: loads, warnings, integrity: integrityErrors(shifted), offsetMs: opts.offsetMs, ms: now() - started, loadedAt: new Date(now()).toISOString(), activityIdFloor };
}
