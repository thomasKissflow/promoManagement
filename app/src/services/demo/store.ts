// In-memory world for the demo implementation, persisted to localStorage as a snapshot.
// Why a snapshot and not a mutation log: no replay (write logic can change between builds without corrupting
// saved state), and shiftWorld re-dates a saved snapshot onto today's calendar on load. Only the collections a
// write has touched are saved (the "dirty" set) and laid over a fresh seed on load, so the snapshot stays small
// and the large static series (sell-out, ERP invoices) are never saved.
import { syncLegacyStage } from "@/domain/engines";
import { COLLECTION_KEYS, type CollectionKey, type World } from "@/domain/types";
import type { KeyValueStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { SEED_VERSION } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { shiftWorld } from "@/seed/shift";
import { buildSeedWorld } from "@/seed/world";
import { ServiceError, type ServicesListener, type Unsubscribe } from "../contracts";

export const SNAPSHOT_KEY = "pg.demo.snapshot";

/**
 * After every write that touched promotions, on both stores: a legacy write that moved a trade activity's legacy stage
 * or status (submit, the funds and authority steps, send-back, reject, advance, terms acceptance, an agent's undo) also
 * moves its stage code, so the Kissflow writer walks the native graph to the matching step (engines/activityFlow.ts).
 */
export function keepStagesInStep(w: World, nowIso: string): void {
  for (const p of w.promotions) syncLegacyStage(p, nowIso);
}
const KNOWN = new Set<string>(COLLECTION_KEYS);

interface Snapshot {
  /** SEED_VERSION, the seed fingerprint, when the snapshot was saved. */
  version: number;
  offsetMs: number;
  /** Only the dirty collections; their keys are the persisted dirty set. */
  collections: Partial<World>;
}

/**
 * What the write modules (writes-*.ts) need. The demo store runs a write against its live world; the Kissflow store
 * (services/kissflow) runs it against a draft, saves the change to Kissflow, reads it back, and only then keeps the draft,
 * so its write resolves later. The rules in the write modules are the same for both.
 */
export interface WriteStore {
  /** The live world. Callers must not mutate it outside write(). */
  world(): World;
  nowIso(): string;
  write<T>(collections: CollectionKey[], fn: (w: World) => T): T | Promise<T>;
}

export interface DemoStore extends WriteStore {
  /** The live world. Callers must not mutate it outside write(). */
  world(): World;
  nowIso(): string;
  /**
   * Runs fn against the live world, then checks the whole world's integrity (ids, references, dates, money).
   * On success saves and notifies; on a throw or a broken world restores the touched collections.
   */
  write<T>(collections: CollectionKey[], fn: (w: World) => T): T;
  subscribe(listener: ServicesListener): Unsubscribe;
  reset(): void;
}

export function createDemoStore(opts: { storage: KeyValueStore; offsetMs: number; now: () => number }): DemoStore {
  const { storage, offsetMs } = opts;
  const listeners = new Set<ServicesListener>();
  const fresh = () => shiftWorld(buildSeedWorld(), offsetMs);

  /**
   * The seed, with a saved snapshot laid over it. Anything suspect (unreadable JSON, another seed's fingerprint,
   * a collection that is not an array, a merged world that fails integrity) starts fresh and drops the snapshot.
   */
  function load(): { world: World; dirty: Set<CollectionKey> } {
    const raw = storage.get(SNAPSHOT_KEY);
    if (raw === null) return { world: fresh(), dirty: new Set() };
    try {
      const snap = JSON.parse(raw) as Partial<Snapshot> | null;
      if (snap === null || typeof snap !== "object" || snap.version !== SEED_VERSION) throw new Error("snapshot from another seed");
      if (typeof snap.offsetMs !== "number" || snap.collections === null || typeof snap.collections !== "object") throw new Error("snapshot has no collections");
      const saved = shiftWorld(snap.collections, offsetMs - snap.offsetMs) as Record<string, unknown>;
      const w = fresh();
      const dirty = new Set<CollectionKey>();
      for (const [k, v] of Object.entries(saved)) {
        if (!KNOWN.has(k) || !Array.isArray(v)) throw new Error(`snapshot collection ${k} is not a list`);
        (w as unknown as Record<string, unknown>)[k] = v;
        dirty.add(k as CollectionKey);
      }
      if (integrityErrors(w).length > 0) throw new Error("snapshot breaks integrity");
      return { world: w, dirty };
    } catch {
      storage.remove(SNAPSHOT_KEY);
      return { world: fresh(), dirty: new Set() };
    }
  }

  const loaded = load();
  let world = loaded.world;
  let dirty = loaded.dirty;

  function save(): void {
    const collections = Object.fromEntries([...dirty].map((k) => [k, world[k]])) as Partial<World>;
    storage.set(SNAPSHOT_KEY, JSON.stringify({ version: SEED_VERSION, offsetMs, collections } satisfies Snapshot));
  }

  function emit(collections: CollectionKey[]): void {
    listeners.forEach((l) => l({ collections }));
  }

  return {
    world: () => world,
    nowIso: () => toDubaiIso(opts.now()),
    write(collections, fn) {
      const touched = [...new Set<CollectionKey>([...collections, "activity"])];
      const backup = touched.map((k) => [k, structuredClone(world[k])] as const);
      try {
        const result = fn(world);
        if (touched.includes("promotions")) keepStagesInStep(world, toDubaiIso(opts.now()));
        const broken = integrityErrors(world);
        if (broken.length > 0) throw new ServiceError("invalid_input", `This change was not saved: ${broken[0]}.`);
        touched.forEach((k) => dirty.add(k));
        save();
        emit(touched);
        return result;
      } catch (e) {
        for (const [k, v] of backup) (world as unknown as Record<string, unknown>)[k] = v;
        throw e;
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reset() {
      storage.remove(SNAPSHOT_KEY);
      world = fresh();
      dirty = new Set();
      emit([...COLLECTION_KEYS]);
    }
  };
}
