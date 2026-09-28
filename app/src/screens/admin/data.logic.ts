// Admin · Data health (directory, extra): records per collection, straight from the world summary every screen reads,
// and the same integrity check the demo store already runs after every write (services/integrity.ts) — re-run here on
// whatever is loaded now, so a presenter can see "0 problems" for themselves rather than take it on faith.
import { COLLECTION_KEYS, type CollectionKey } from "@/domain/types";
import type { ReadableKey } from "@/services/collections";

const EXCLUDED: ReadonlySet<CollectionKey> = new Set(["aiConversations", "aiSettings"] satisfies CollectionKey[]);

/** Every collection a screen can read whole (services/collections.ts leaves out AI conversations and settings: browser-local, not screen data). */
export const DATA_KEYS = COLLECTION_KEYS.filter((k): k is ReadableKey => !EXCLUDED.has(k));

export interface DataRow {
  key: CollectionKey;
  count: number;
}

/** One row per collection, in the world's own order, straight from the summary counts. */
export function dataRows(counts: Record<CollectionKey, number>): DataRow[] {
  return COLLECTION_KEYS.map((key) => ({ key, count: counts[key] }));
}
