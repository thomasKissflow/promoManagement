// Start a new promotion from a past one (how planners usually begin: last year's Ramadan, re-dated). The copy keeps
// the retailer, stores, lines and targets, moves the window to the new start with the same length, and is funded by
// an approved envelope that covers the brand and the new window, found by code. Nothing is submitted: it opens as a draft.
import { isInPlanning } from "@/domain/engines";
import type { Id, World } from "@/domain/types";
import { DAY_MS, dubaiDayStart, shiftIso } from "@/lib/time";
import type { DraftInput } from "@/services/contracts";

export const COPY_KEYS = ["promotions", "promotionLines", "retailPartners", "supportEnvelopes"] as const;
type CopySlice = Pick<World, (typeof COPY_KEYS)[number]>;

export interface CopyOption {
  id: Id;
  label: string;
  days: number;
}

const days = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS);

/** Past promotions with a plan to copy (any that left draft, with lines), newest first. */
export function copyOptions(w: CopySlice): CopyOption[] {
  const partner = new Map(w.retailPartners.map((r) => [r.id, r.name]));
  const withLines = new Set(w.promotionLines.map((l) => l.promotionId));
  return w.promotions
    .filter((p) => !isInPlanning(p) && withLines.has(p.id))
    .sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id))
    .map((p) => ({ id: p.id, label: `${p.name} · ${partner.get(p.partnerId) ?? p.partnerId} · ${p.id}`, days: days(p.start, p.end) }));
}

/** The draft input for a copy starting on `startDate` ("YYYY-MM-DD"), or why it cannot be made. */
export function copyDraftInput(w: CopySlice, sourceId: Id, startDate: string, ownerId: Id): { input: DraftInput } | { error: string } {
  const src = w.promotions.find((p) => p.id === sourceId);
  if (src === undefined) return { error: "Pick a promotion to copy." };
  let start: string;
  try {
    start = dubaiDayStart(startDate);
  } catch {
    return { error: "Pick a start date." };
  }
  const end = shiftIso(start, days(src.start, src.end) * DAY_MS);
  const env = w.supportEnvelopes.find((e) => e.status === "approved" && e.brandIds.includes(src.brandId) && e.periodStart <= start && end <= e.periodEnd);
  if (env === undefined) return { error: "No approved envelope covers this brand for the new dates. Pick dates inside an envelope's period, or ask the principal for one." };
  const lines = w.promotionLines
    .filter((l) => l.promotionId === src.id)
    .map((l) => ({ mechanicId: l.mechanicId, skuId: l.skuId, storeId: l.storeId, plannedQty: l.plannedQty, unitRate: l.unitRate, targetQty: l.targetQty, note: l.note }));
  return {
    input: {
      name: `${src.name} · copy`, brandId: src.brandId, partnerId: src.partnerId, envelopeId: env.id, ownerId, start, end, seasonalWindowId: null,
      objective: src.objective, successMetric: src.successMetric, storeIds: src.storeIds, lines, origin: "manual"
    }
  };
}
