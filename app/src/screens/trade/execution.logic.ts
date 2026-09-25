// Trade Marketing's Execution (EXPERIENCE §4.3, Act 9): every promotion in market, its stores verified out of the total,
// the live status sentence (executionStatus, rules), an evidence map by store, the open issues with the field's own
// words, and what the Evidence Chaser is doing, run now against the demo clock on usable photos only (M9).
import { evidenceGate, executionStatus, isPhotoMechanic, mechanicIdsWhere, verifiedStoreIds, type ChaseAction, type EvidenceGateResult, type ExecutionStatus } from "@/domain/engines";
import type { AgentRun, Evidence, EvidenceCheck, Id, Promotion, VisitUpdate, World } from "@/domain/types";
import { chaseWithUsablePhotos } from "../field/today.logic";
import { isSimulatedEvidence } from "../shared/fieldActivity.logic";
import { personName } from "../shared/people";
import type { MapPoint } from "@/ui/map/storeMap.logic";
import { daysBetween } from "./calendar.logic";
import { inMarketNow } from "./workspace.logic";

export const EXECUTION_KEYS = ["promotions", "promotionLines", "storeVisits", "evidence", "stores", "mechanics", "agentPolicies", "agentRuns", "people", "policies", "retailPartners"] as const;
export type ExecutionSlice = Pick<World, (typeof EXECUTION_KEYS)[number]>;

export type StoreState = "verified" | "issue" | "missed" | "not_visited";

export interface StoreCell {
  storeId: Id;
  name: string;
  city: string;
  lat: number;
  lng: number;
  state: StoreState;
  /** Checks that are not passing, for an issue. */
  checks: EvidenceCheck[];
  /** The newest photo at this store for this promotion. */
  photo: Evidence | null;
  simulated: boolean;
  /** The next planned visit, for a store with no photo. */
  nextVisitAt: string | null;
}

export interface OpenIssue {
  storeId: Id;
  storeName: string;
  kind: "check" | "missed" | "not_visited";
  checks: EvidenceCheck[];
  label: string;
  /** The field's latest update that raised an exception at this store, if any. */
  update: (VisitUpdate & { byName: string }) | null;
  photo: Evidence | null;
  nextVisitAt: string | null;
}

export interface ChaserLine {
  storeId: Id;
  storeName: string;
  action: ChaseAction;
  reason: string;
  who: string;
}

export interface FieldUpdate {
  at: string;
  storeName: string;
  byName: string;
  text: string;
  issue: VisitUpdate["issue"];
}

export interface ExecutionPromotion {
  promotion: Promotion;
  partnerName: string;
  daysLeft: number;
  status: ExecutionStatus;
  gate: (EvidenceGateResult & { spend: number }) | null;
  stores: StoreCell[];
  issues: OpenIssue[];
  chaser: { outcome: string; daysLeft: number; lines: ChaserLine[]; escalatedTo: string | null; enabled: boolean };
  runs: AgentRun[];
  updates: FieldUpdate[];
  photos: Array<{ evidence: Evidence; storeName: string; simulated: boolean }>;
  simulatedPhotos: number;
}

export interface ExecutionView {
  promotions: ExecutionPromotion[];
  stats: { inMarket: number; stores: number; verified: number; issues: number; notVisited: number };
}

const ISSUE_TEXT: Record<EvidenceCheck, string> = { display: "No display", skus: "SKUs missing", price: "Price tag wrong" };
const STATE_ORDER: Record<StoreState, number> = { issue: 0, missed: 1, not_visited: 2, verified: 3 };

function promotionView(w: ExecutionSlice, p: Promotion, asOf: string): ExecutionPromotion {
  const storeName = (id: Id) => w.stores.find((s) => s.id === id)?.name ?? id;
  const photoMechs = mechanicIdsWhere(w.mechanics, isPhotoMechanic);
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const photoLines = lines.filter((l) => photoMechs.has(l.mechanicId));
  const status = executionStatus(p, w.evidence, w.storeVisits);
  const threshold = w.policies[0]?.evidenceCoverageThreshold ?? 0.9;
  let gate: ExecutionPromotion["gate"] = null;
  if (photoLines.length > 0) {
    const spend = photoLines.reduce((a, l) => a + l.plannedSpend, 0);
    const storeIds = [...new Set(photoLines.flatMap((l) => (l.storeId !== null ? [l.storeId] : p.storeIds)))];
    gate = { ...evidenceGate({ proof: "photo", claimedAmount: spend, storeIds, verified: verifiedStoreIds(w.evidence, p), threshold, hasProof: false }), spend };
  }
  const own = w.evidence.filter((e) => e.promotionId === p.id).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.id.localeCompare(a.id));
  const visits = w.storeVisits.filter((v) => v.promotionId === p.id);
  const nextVisit = (storeId: Id) => visits.filter((v) => v.storeId === storeId && v.status === "scheduled").sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))[0]?.scheduledFor ?? null;
  const issueOf = new Map(status.issues.map((x) => [x.storeId, x.checks]));
  const stores: StoreCell[] = p.storeIds.flatMap((id) => {
    const st = w.stores.find((s) => s.id === id);
    if (st === undefined) return [];
    const photo = own.find((e) => e.storeId === id) ?? null;
    const state: StoreState = status.verifiedStoreIds.includes(id) ? "verified" : issueOf.has(id) ? "issue" : status.missedStoreIds.includes(id) ? "missed" : "not_visited";
    return [{ storeId: id, name: st.name, city: st.city, lat: st.lat, lng: st.lng, state, checks: issueOf.get(id) ?? [], photo, simulated: photo !== null && isSimulatedEvidence(photo), nextVisitAt: state === "verified" ? null : nextVisit(id) }];
  });
  const updates: FieldUpdate[] = visits
    .flatMap((v) => (v.updates ?? []).map((u) => ({ at: u.at, storeName: storeName(v.storeId), byName: personName(w.people, u.byId), text: u.text, issue: u.issue })))
    .sort((a, b) => b.at.localeCompare(a.at));
  const latestException = (storeId: Id) => {
    const found = visits.flatMap((v) => (v.storeId === storeId ? (v.updates ?? []) : [])).filter((u) => u.issue !== null).sort((a, b) => b.at.localeCompare(a.at))[0];
    return found === undefined ? null : { ...found, byName: personName(w.people, found.byId) };
  };
  const issues: OpenIssue[] = [
    ...status.issues.map((x) => ({ storeId: x.storeId, storeName: storeName(x.storeId), kind: "check" as const, checks: x.checks, label: x.checks.length > 0 ? x.checks.map((c) => ISSUE_TEXT[c]).join(", ") : "Photo not verified yet", update: latestException(x.storeId), photo: own.find((e) => e.storeId === x.storeId) ?? null, nextVisitAt: null })),
    ...status.missedStoreIds.map((id) => ({ storeId: id, storeName: storeName(id), kind: "missed" as const, checks: [], label: "Visit missed", update: null, photo: null, nextVisitAt: nextVisit(id) })),
    ...status.notVisitedStoreIds.map((id) => ({ storeId: id, storeName: storeName(id), kind: "not_visited" as const, checks: [], label: "Not yet visited", update: null, photo: null, nextVisitAt: nextVisit(id) }))
  ];
  const policy = w.agentPolicies.find((x) => x.agent === "evidence_chaser");
  const d = chaseWithUsablePhotos(w, p, asOf);
  const who = (visitId: Id | null) => {
    const v = visitId === null ? undefined : w.storeVisits.find((x) => x.id === visitId);
    return v === undefined ? "Trade Marketing" : personName(w.people, v.merchandiserId);
  };
  const chaser = {
    outcome: d.outcome,
    daysLeft: d.daysLeft,
    enabled: policy?.enabled ?? true,
    escalatedTo: d.escalatedTo,
    lines: d.stores.filter((s) => s.action !== "none").map((s) => ({ storeId: s.storeId, storeName: storeName(s.storeId), action: s.action, reason: s.reason, who: who(s.visitId) }))
  };
  const runs = w.agentRuns
    .filter((r) => r.agent === "evidence_chaser" && r.at <= asOf && r.recordsTouched.some((t) => t.kind === "promotion" && t.id === p.id))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 3);
  const photos = own.slice(0, 8).map((e) => ({ evidence: e, storeName: storeName(e.storeId), simulated: isSimulatedEvidence(e) }));
  const today = `${asOf.slice(0, 10)}T00:00:00+04:00`;
  return {
    promotion: p,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    daysLeft: daysBetween(today, p.end) + 1,
    status,
    gate,
    stores: stores.sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.name.localeCompare(b.name)),
    issues,
    chaser,
    runs,
    updates,
    photos,
    simulatedPhotos: own.filter(isSimulatedEvidence).length
  };
}

/** In-market promotions, the one closing first on top. */
export function executionView(w: ExecutionSlice, asOf: string): ExecutionView {
  const promotions = w.promotions
    .filter((p) => inMarketNow(p, asOf))
    .sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id))
    .map((p) => promotionView(w, p, asOf));
  return {
    promotions,
    stats: {
      inMarket: promotions.length,
      stores: promotions.reduce((a, x) => a + x.status.total, 0),
      verified: promotions.reduce((a, x) => a + x.status.verifiedStoreIds.length, 0),
      issues: promotions.reduce((a, x) => a + x.status.issues.length + x.status.missedStoreIds.length, 0),
      notVisited: promotions.reduce((a, x) => a + x.status.notVisitedStoreIds.length, 0)
    }
  };
}

/** The evidence map (no maps SDK): the stores grouped by city, the largest group first, each with its verified count. */
export function storesByCity(cells: readonly StoreCell[]): Array<{ city: string; verified: number; stores: StoreCell[] }> {
  const cities = [...new Set(cells.map((c) => c.city))];
  return cities
    .map((city) => {
      const stores = cells.filter((c) => c.city === city);
      return { city, verified: stores.filter((c) => c.state === "verified").length, stores };
    })
    .sort((a, b) => b.stores.length - a.stores.length || a.city.localeCompare(b.city));
}

/** The promotion's stores as map points, each drawn by its evidence state (the map's legend keys are the StoreState values). */
export function storeMapPoints(cells: readonly StoreCell[]): MapPoint[] {
  return cells.map((c) => ({ id: c.storeId, label: c.name, city: c.city, lat: c.lat, lng: c.lng, kind: c.state }));
}
