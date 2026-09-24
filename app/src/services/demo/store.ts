// In-memory world for the demo implementation, persisted to localStorage as a snapshot.
// Why a snapshot and not a mutation log: no replay (write logic can change between builds without corrupting
// saved state), and shiftWorld re-dates a saved snapshot onto today's calendar on load. The large static
// series (sell-out, ERP invoices) are never written, so they are left out and the snapshot stays small.
import { COLLECTION_KEYS, type CollectionKey, type World } from "@/domain/types";
import type { KeyValueStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { SEED_VERSION } from "@/seed/constants";
import { shiftWorld } from "@/seed/shift";
import { buildSeedWorld } from "@/seed/world";
import type { ServicesListener, Unsubscribe } from "../contracts";

export const SNAPSHOT_KEY = "pg.demo.snapshot";
const STATIC_COLLECTIONS = new Set<CollectionKey>(["sellOut", "erpInvoices"]);
const SAVED_COLLECTIONS = COLLECTION_KEYS.filter((k) => !STATIC_COLLECTIONS.has(k));

interface Snapshot {
  version: number;
  offsetMs: number;
  collections: Partial<World>;
}

export interface DemoStore {
  /** The live world. Callers must not mutate it outside write(). */
  world(): World;
  nowIso(): string;
  /** Runs fn against the live world; on success saves and notifies, on a throw restores the touched collections. */
  write<T>(collections: CollectionKey[], fn: (w: World) => T): T;
  subscribe(listener: ServicesListener): Unsubscribe;
  reset(): void;
}

export function createDemoStore(opts: { storage: KeyValueStore; offsetMs: number; now: () => number }): DemoStore {
  const { storage, offsetMs } = opts;
  const listeners = new Set<ServicesListener>();
  const fresh = () => shiftWorld(buildSeedWorld(), offsetMs);

  function load(): World {
    const w = fresh();
    let snap: Snapshot | null = null;
    try {
      snap = JSON.parse(storage.get(SNAPSHOT_KEY) ?? "null") as Snapshot | null;
    } catch {
      snap = null;
    }
    if (snap === null || snap.version !== SEED_VERSION) return w;
    const saved = shiftWorld(snap.collections, offsetMs - snap.offsetMs);
    for (const k of SAVED_COLLECTIONS) if (saved[k] !== undefined) (w as unknown as Record<string, unknown>)[k] = saved[k];
    return w;
  }

  let world = load();

  function save(): void {
    const collections = Object.fromEntries(SAVED_COLLECTIONS.map((k) => [k, world[k]])) as Partial<World>;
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
      emit([...COLLECTION_KEYS]);
    }
  };
}
