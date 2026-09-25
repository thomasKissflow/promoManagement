// Joel's Today (EXPERIENCE §4.6, Act 9): the Evidence Chaser's nudges pinned on top, then today's visits in order with
// the promotion tasks at each store. The Chaser runs live against the demo clock and counts only usable photos (M9).
import { defaultAgentPolicy, evidenceChaser, isFreeGoodsMechanic, isPriceOffMechanic, isStoreTargetedMechanic, type ChaseAction, type ChaserDecision } from "@/domain/engines";
import type { Evidence, Id, Mechanic, Promotion, StoreVisit, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { isSimulatedVisit, isUsablePhoto, merchandiserFor } from "../shared/fieldActivity.logic";
import { personName } from "../shared/people";
import { inMarketNow } from "../trade/workspace.logic";

export const TODAY_KEYS = ["promotions", "promotionLines", "storeVisits", "evidence", "stores", "mechanics", "agentPolicies", "people", "skus", "brands", "policies"] as const;
export type TodaySlice = Pick<World, (typeof TODAY_KEYS)[number]>;

/** The Evidence Chaser (G7) on one promotion, fed only usable photos: a failed, pending or out-of-geofence photo is not proof (M9). */
export function chaseWithUsablePhotos(w: Pick<World, "promotionLines" | "evidence" | "storeVisits" | "mechanics" | "stores" | "agentPolicies">, p: Promotion, asOf: string): ChaserDecision {
  const policy = w.agentPolicies.find((x) => x.agent === "evidence_chaser") ?? defaultAgentPolicy("evidence_chaser");
  const evidence = w.evidence.filter((e) => e.promotionId === p.id && isUsablePhoto(e, p));
  return evidenceChaser(p, { promotionLines: w.promotionLines, evidence, storeVisits: w.storeVisits, mechanics: w.mechanics, stores: w.stores }, asOf, policy);
}

export type PhotoState = "verified" | "issue" | "none";

/** A store's proof for a promotion: a usable photo, only photos that are not proof yet, or none. */
export function photoState(evidence: readonly Evidence[], p: Promotion, storeId: Id): PhotoState {
  const own = evidence.filter((e) => e.promotionId === p.id && e.storeId === storeId);
  if (own.some((e) => isUsablePhoto(e, p))) return "verified";
  return own.length > 0 ? "issue" : "none";
}

export interface Nudge {
  storeId: Id;
  storeName: string;
  promotionId: Id;
  promotionName: string;
  action: ChaseAction;
  /** The Chaser's own reason, e.g. "Visit due today and no photo yet." */
  reason: string;
  daysLeft: number;
  visitId: Id | null;
  /** When the store has a photo that is not proof yet (M9). */
  photoNote: string | null;
}

export interface VisitCard {
  visit: StoreVisit;
  storeName: string;
  city: string;
  promotionName: string;
  state: "done" | "due" | "planned" | "missed";
  tasks: string[];
  photo: PhotoState;
  /** Written by the presenter's fast-forward: "simulated" for a visit it completed, "planned" for one it only planned. */
  simulated: "simulated" | "planned" | null;
}

export interface TodayView {
  personName: string;
  today: string;
  chaserOn: boolean;
  nudges: Nudge[];
  visits: VisitCard[];
  upcoming: VisitCard[];
  inMarket: number;
}

const shortSku = (name: string, brand: string) => (name.startsWith(`${brand} `) ? name.slice(brand.length + 1) : name);

/** The promotion's tasks at one store, from its plan lines: the display, the promo prices, the free goods, then the photo. */
export function storeTasks(w: Pick<World, "promotionLines" | "mechanics" | "skus" | "brands">, p: Promotion, storeId: Id): string[] {
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id && (l.storeId === null || l.storeId === storeId));
  const brand = w.brands.find((b) => b.id === p.brandId)?.name ?? "";
  const is = (pred: (m: Mechanic) => boolean, id: Id) => {
    const m = w.mechanics.find((x) => x.id === id);
    return m !== undefined && pred(m);
  };
  const sku = (id: Id | null) => shortSku(w.skus.find((s) => s.id === id)?.name ?? "", brand);
  const tasks: string[] = [];
  if (lines.some((l) => l.storeId === storeId && is(isStoreTargetedMechanic, l.mechanicId))) tasks.push(`Gondola end built with the ${brand} range`);
  const promo = lines.filter((l) => l.skuId !== null && is(isPriceOffMechanic, l.mechanicId)).map((l) => sku(l.skuId));
  if (promo.length > 0) tasks.push(`Promo price on the tags: ${promo.join(", ")}`);
  const free = lines.filter((l) => l.skuId !== null && is(isFreeGoodsMechanic, l.mechanicId)).map((l) => sku(l.skuId));
  if (free.length > 0) tasks.push(`Free goods on display: ${free.join(", ")}`);
  tasks.push("Shelf photo taken at the store");
  return tasks;
}

function card(w: TodaySlice, v: StoreVisit, asOf: string): VisitCard | null {
  const p = w.promotions.find((x) => x.id === v.promotionId);
  const st = w.stores.find((x) => x.id === v.storeId);
  if (p === undefined || st === undefined) return null;
  const state = v.status === "completed" ? "done" : v.status === "missed" ? "missed" : v.scheduledFor.slice(0, 10) <= asOf.slice(0, 10) ? "due" : "planned";
  return { visit: v, storeName: st.name, city: st.city, promotionName: p.name, state, tasks: storeTasks(w, p, st.id), photo: photoState(w.evidence, p, st.id), simulated: !isSimulatedVisit(v) ? null : v.status === "completed" ? "simulated" : "planned" };
}

const bySchedule = (a: VisitCard, b: VisitCard) => a.visit.scheduledFor.localeCompare(b.visit.scheduledFor) || a.visit.id.localeCompare(b.visit.id);

/** How many days ahead "Coming up" looks. */
export const UPCOMING_DAYS = 3;

export function todayView(w: TodaySlice, personId: Id, asOf: string): TodayView {
  const today = asOf.slice(0, 10);
  const horizon = addDays(`${today}T00:00:00+04:00`, UPCOMING_DAYS + 1);
  const inMarket = w.promotions.filter((p) => inMarketNow(p, asOf)).sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
  const storeName = (id: Id) => w.stores.find((s) => s.id === id)?.name ?? id;
  const policy = w.agentPolicies.find((x) => x.agent === "evidence_chaser");
  const nudges: Nudge[] = inMarket.flatMap((p) => {
    const d = chaseWithUsablePhotos(w, p, asOf);
    return d.stores
      .filter((s) => s.action !== "none")
      .filter((s) => (s.visitId !== null ? w.storeVisits.find((v) => v.id === s.visitId)?.merchandiserId : merchandiserFor(w, s.storeId)) === personId)
      .map((s) => {
        const photos = w.evidence.filter((e) => e.promotionId === p.id && e.storeId === s.storeId);
        return {
          storeId: s.storeId,
          storeName: storeName(s.storeId),
          promotionId: p.id,
          promotionName: p.name,
          action: s.action,
          reason: s.reason,
          daysLeft: d.daysLeft,
          visitId: s.visitId,
          photoNote: photos.length > 0 ? "A photo was taken, but it is not proof yet: it has an open issue." : null
        };
      });
  });
  const ACTION_ORDER: Record<ChaseAction, number> = { escalate: 0, nudge: 1, replan: 2, none: 3 };
  nudges.sort((a, b) => ACTION_ORDER[a.action] - ACTION_ORDER[b.action] || a.daysLeft - b.daysLeft || a.storeName.localeCompare(b.storeName));
  const mine = w.storeVisits.filter((v) => v.merchandiserId === personId);
  const visits = mine.filter((v) => v.scheduledFor.startsWith(today)).flatMap((v) => card(w, v, asOf) ?? []).sort(bySchedule);
  const upcoming = mine.filter((v) => v.status === "scheduled" && v.scheduledFor.slice(0, 10) > today && v.scheduledFor < horizon).flatMap((v) => card(w, v, asOf) ?? []).sort(bySchedule);
  return { personName: personName(w.people, personId), today: `${today}T00:00:00+04:00`, chaserOn: policy?.enabled ?? true, nudges, visits, upcoming, inMarket: inMarket.length };
}
