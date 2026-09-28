// Joel's Stores (EXPERIENCE §4.6 "Stores", directory): every store on his route, when he was last there, his next
// scheduled visit, the open issues on record, and how far the live promotions there are proven.
import { verifiedStoreIds } from "@/domain/engines";
import type { Id, World } from "@/domain/types";
import { inMarketNow } from "../trade/workspace.logic";
import { issueResolved } from "./issues.logic";

export const STORES_KEYS = ["stores", "storeVisits", "promotions", "evidence", "people"] as const;
export type StoresSlice = Pick<World, (typeof STORES_KEYS)[number]>;

export interface StoreRow {
  storeId: Id;
  name: string;
  area: string;
  /** The most recent completed visit's visitedAt, or null when none has happened yet. */
  lastVisitAt: string | null;
  /** The soonest scheduled visit still to come, or null when none is booked. */
  nextVisitAt: string | null;
  /** A visit (any status) scheduled today: the store row can open it directly. */
  todayVisitId: Id | null;
  openIssues: number;
  /** Verified vs. the live promotions this store is part of; null when none of them is in market now. */
  live: { verified: number; total: number } | null;
}

/** Every store this merchandiser has a visit on record for, A–Z. */
export function storesView(w: StoresSlice, personId: Id, asOf: string): StoreRow[] {
  const today = asOf.slice(0, 10);
  const mine = w.storeVisits.filter((v) => v.merchandiserId === personId);
  const storeIds = [...new Set(mine.map((v) => v.storeId))];
  const evidenceSoFar = w.evidence.filter((e) => e.capturedAt <= asOf);
  const live = w.promotions.filter((p) => inMarketNow(p, asOf));
  return storeIds
    .flatMap((storeId): StoreRow[] => {
      const store = w.stores.find((s) => s.id === storeId);
      if (store === undefined) return [];
      const visits = mine.filter((v) => v.storeId === storeId);
      const completed = visits.filter((v) => v.status === "completed" && v.visitedAt !== null && v.visitedAt <= asOf).sort((a, b) => (b.visitedAt as string).localeCompare(a.visitedAt as string));
      const upcoming = visits.filter((v) => v.status === "scheduled" && v.scheduledFor >= asOf).sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
      const todayVisit = visits.find((v) => v.scheduledFor.startsWith(today)) ?? null;
      const openIssues = visits.reduce((n, v) => n + (v.updates ?? []).filter((u) => u.issue !== null && u.at <= asOf && !issueResolved(evidenceSoFar, v.promotionId, v.storeId, u.issue.check)).length, 0);
      const theseLive = live.filter((p) => p.storeIds.includes(storeId));
      const verified = theseLive.filter((p) => verifiedStoreIds(evidenceSoFar, p).has(storeId)).length;
      return [
        {
          storeId,
          name: store.name,
          area: store.city,
          lastVisitAt: completed[0]?.visitedAt ?? null,
          nextVisitAt: upcoming[0]?.scheduledFor ?? null,
          todayVisitId: todayVisit?.id ?? null,
          openIssues,
          live: theseLive.length === 0 ? null : { verified, total: theseLive.length }
        }
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
