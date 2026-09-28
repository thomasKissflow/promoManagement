// A copy of the last Kissflow load, kept in this browser (IndexedDB), so reopening the Custom UI (Kissflow reloads the
// page on every open) shows the screens at once while a fresh read runs in the background. The copy is only used for
// the same day's world offset and flow list, and for a few hours; anything else, or no IndexedDB, is a normal load.
import type { Hydrated } from "./hydrate";
import { FLOW_LIST } from "./flows";

export const SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const DB = "pg-kissflow";
const STORE = "snapshot";
const KEY = "last-load";
const VERSION = 1;

export interface Snapshot {
  v: number;
  flows: string;
  savedAt: number;
  hydrated: Hydrated;
}

/** Which flows the copy was read from: a new blueprint (flows added or renamed) makes an old copy unusable. */
export const flowsFingerprint = (): string => FLOW_LIST.map((f) => `${f.key}:${f.id ?? f.name}`).join("|");

/** Usable when it is this version, from the same flows, from the same day's offset, and recent. */
export function snapshotUsable(s: Snapshot | undefined, now: number, offsetMs: number, fingerprint: string = flowsFingerprint()): s is Snapshot {
  if (s === undefined || s.v !== VERSION || s.flows !== fingerprint) return false;
  if (s.hydrated.offsetMs !== offsetMs) return false;
  if (s.hydrated.flows.some((f) => f.state === "failed")) return false;
  const age = now - s.savedAt;
  return age >= 0 && age <= SNAPSHOT_MAX_AGE_MS;
}

function open(): Promise<IDBDatabase | undefined> {
  return new Promise((resolve) => {
    try {
      const idb = globalThis.indexedDB;
      if (idb === undefined) return resolve(undefined);
      const req = idb.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
      req.onblocked = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (db === undefined) return resolve(undefined);
        try {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          tx.oncomplete = () => {
            db.close();
            resolve(req === undefined ? undefined : (req.result as T));
          };
          tx.onerror = tx.onabort = () => {
            db.close();
            resolve(undefined);
          };
        } catch {
          db.close();
          resolve(undefined);
        }
      })
  );
}

export const readSnapshot = (): Promise<Snapshot | undefined> => run<Snapshot>("readonly", (s) => s.get(KEY));

/** Never throws: a copy that cannot be saved only means the next open reads Kissflow in full. */
export function writeSnapshot(hydrated: Hydrated, now: number = Date.now()): Promise<void> {
  if (hydrated.flows.some((f) => f.state === "failed")) return Promise.resolve();
  const snap: Snapshot = { v: VERSION, flows: flowsFingerprint(), savedAt: now, hydrated };
  return run<void>("readwrite", (s) => void s.put(snap, KEY)).then(() => undefined);
}

export const clearSnapshot = (): Promise<void> => run<void>("readwrite", (s) => void s.delete(KEY)).then(() => undefined);
