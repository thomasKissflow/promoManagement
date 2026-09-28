// Joel's Me (EXPERIENCE §4.6 "Me", record): his profile from the seed, and this week's activity — a rolling 7 days
// ending today, computed from the data every time, never tracked as a separate number.
import type { Id, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { isUsablePhoto } from "../shared/fieldActivity.logic";
import { issueResolved } from "./issues.logic";

export const ME_KEYS = ["people", "storeVisits", "evidence", "promotions", "stores"] as const;
export type MeSlice = Pick<World, (typeof ME_KEYS)[number]>;

/** How many days "This week" looks back, today included. */
export const WEEK_DAYS = 7;

export interface MeProfile {
  name: string;
  title: string;
  /** The cities of the stores on his route, from his own visits (the seed's territory split, re-derived). */
  area: string;
}

export interface WeekStats {
  from: string;
  /** Exclusive. */
  to: string;
  visitsPlanned: number;
  visitsDone: number;
  photosCaptured: number;
  /** Usable-proof share of this week's photos (M9); null when he captured none this week. */
  usablePhotoShare: number | null;
  issuesRaised: number;
  issuesFixed: number;
}

export interface MeView {
  profile: MeProfile;
  week: WeekStats;
}

export function meProfile(w: Pick<World, "people" | "storeVisits" | "stores">, personId: Id): MeProfile {
  const person = w.people.find((p) => p.id === personId);
  const cities = [
    ...new Set(
      w.storeVisits
        .filter((v) => v.merchandiserId === personId)
        .flatMap((v) => {
          const store = w.stores.find((s) => s.id === v.storeId);
          return store === undefined ? [] : [store.city];
        })
    )
  ].sort((a, b) => a.localeCompare(b));
  return { name: person?.name ?? personId, title: person?.title ?? "", area: cities.length === 0 ? "No stores yet" : cities.join(" · ") };
}

export function weekStats(w: MeSlice, personId: Id, asOf: string): WeekStats {
  const todayDay = `${asOf.slice(0, 10)}T00:00:00+04:00`;
  const from = addDays(todayDay, -(WEEK_DAYS - 1));
  const to = addDays(todayDay, 1);
  const mine = w.storeVisits.filter((v) => v.merchandiserId === personId);
  const scheduledThisWeek = mine.filter((v) => v.scheduledFor >= from && v.scheduledFor < to);
  const visitsDone = scheduledThisWeek.filter((v) => v.status === "completed").length;
  const photos = w.evidence.filter((e) => e.capturedBy.kind === "field" && e.capturedBy.personId === personId && e.capturedAt >= from && e.capturedAt < to);
  const usable = photos.filter((e) => {
    const p = w.promotions.find((x) => x.id === e.promotionId);
    return p !== undefined && isUsablePhoto(e, p);
  });
  // An update's own timestamp decides its week, not when the visit it sits on was scheduled.
  const raised = mine.flatMap((v) => (v.updates ?? []).filter((u) => u.issue !== null && u.at >= from && u.at < to).map((u) => ({ v, u })));
  const evidenceToDate = w.evidence.filter((e) => e.capturedAt <= asOf);
  const fixed = raised.filter(({ v, u }) => u.issue !== null && issueResolved(evidenceToDate, v.promotionId, v.storeId, u.issue.check));
  return {
    from,
    to,
    visitsPlanned: scheduledThisWeek.length,
    visitsDone,
    photosCaptured: photos.length,
    usablePhotoShare: photos.length === 0 ? null : usable.length / photos.length,
    issuesRaised: raised.length,
    issuesFixed: fixed.length
  };
}

export function meView(w: MeSlice, personId: Id, asOf: string): MeView {
  return { profile: meProfile(w, personId), week: weekStats(w, personId, asOf) };
}
