// Act 9's presenter fast-forward (STORYLINE time model, "always a visible demo control"): it moves the demo clock into
// Ramadan Hydration 2027's window and writes, through the services, the field activity that would have happened by
// then. Every record it writes says "Simulated field activity". The 2F guided-demo panel reads this module.
import { activityGroup, capturedInWindow, geofenceCheck, isTradeActivity, isVerified, stageAssigneesAt, type LatLng } from "@/domain/engines";
import type { ActivityStageCode, Actor, Evidence, EvidenceVerdict, Id, Promotion, Store, StoreVisit, World } from "@/domain/types";
import { hashString } from "@/lib/rng";
import { addDays, dubaiDayIndex, shiftIso, toDubaiIso } from "@/lib/time";
import { readCollection } from "@/services/collections";
import type { EvidenceInput, Services, VisitInput } from "@/services/contracts";

export const ACT9_PROMOTION_ID = "PRM-2027-0007";
/** Five days before the window's last day: inside the Evidence Chaser's chase horizon (chaseDaysBefore 5), well before the claim window. */
export const ACT9_DAYS_BEFORE_END = 5;
/** Demo time of day the fast-forward lands on, Dubai. */
export const ACT9_TIME = "10:40";
/** Joel captures this store live, on stage. */
export const ACT9_LIVE_STORE = "st-pg-al-barsha";
/** The store with no visit yet: its visit is planned for tomorrow, and the Chaser nudges it. */
export const ACT9_UNVISITED_STORE = "st-pg-mirdif";
/** Joel's first stop this morning, already done, so his route shows a finished visit. */
export const ACT9_EARLY_STORE = "st-pg-deira";

export const SIMULATED_LABEL = "Simulated field activity";
const SIMULATED_NOTE = `${SIMULATED_LABEL} (demo fast-forward)`;
const PLANNED_NOTE = `${SIMULATED_LABEL} (demo fast-forward): visit planned`;
const SIMULATED_SEED = "simulated-";

export const isSimulatedVisit = (v: Pick<StoreVisit, "note">): boolean => v.note?.startsWith(SIMULATED_LABEL) === true;
/** Simulated photos carry the marker in their illustration seed: Evidence has no note of its own. */
export const isSimulatedEvidence = (e: Pick<Evidence, "photo">): boolean => e.photo.seed.startsWith(SIMULATED_SEED);

/** M9: only a usable photo is proof. A pending, failed or out-of-geofence photo, or one outside the window, is not. */
export function isUsablePhoto(e: Evidence, p: Pick<Promotion, "start" | "end">): boolean {
  return isVerified(e) && capturedInWindow(e.capturedAt, p);
}

/** The demo instant Act 9 opens on: 10:40 Dubai time, five days before the promotion's last day. */
export function act9Target(p: Pick<Promotion, "end">): string {
  const [h, m] = ACT9_TIME.split(":").map(Number);
  return shiftIso(addDays(p.end, -ACT9_DAYS_BEFORE_END), (h * 60 + m) * 60_000);
}

export type Act9State =
  | { kind: "missing" }
  | { kind: "not_approved"; promotion: Promotion }
  | { kind: "ended"; promotion: Promotion }
  | { kind: "ready"; promotion: Promotion; target: string; steps: number }
  | { kind: "done"; promotion: Promotion; target: string };

export type SimWorld = Pick<World, "promotions" | "stores" | "storeVisits" | "evidence" | "people" | "skus" | "policies">;

/** Where the presenter control stands: can it run, and has it already brought the demo into the window? */
export function act9State(w: SimWorld, asOf: string): Act9State {
  const p = w.promotions.find((x) => x.id === ACT9_PROMOTION_ID);
  if (p === undefined) return { kind: "missing" };
  // On the activity spine: from Approved on (scheduled or in market). Before approval, cancelled or past execution, nothing moves.
  const group = activityGroup(p);
  if (group !== "scheduled" && group !== "in_market") return group === "in_progress" || group === "at_approval" || group === "off" ? { kind: "not_approved", promotion: p } : { kind: "ended", promotion: p };
  const target = act9Target(p);
  if (asOf >= addDays(p.end, 1)) return { kind: "ended", promotion: p };
  const steps = simulationPlan(w, p, target).length;
  const arrived = asOf.slice(0, 10) === target.slice(0, 10);
  return arrived && steps === 0 ? { kind: "done", promotion: p, target } : { kind: "ready", promotion: p, target, steps };
}

// ── The simulation plan ──────────────────────────────────────────────────────
/** The steps between approval and execution the fast-forward walks on the start date, in graph order (D61/D47 pattern). */
export const START_STAGES: readonly ActivityStageCode[] = ["ACT.APPROVED", "ACT.ACCEPT", "ACT.READY"];

/** Who decides each step on the start date: the step's holder of record (the presenter acts for them, recorded and labelled). */
export interface StartHolder {
  personId: Id;
  name: string;
}

export type SimStep =
  /** Into execution on the start date through the activity's own steps (never a legacy advance, rebase T3.4-09). */
  | { kind: "start"; promotionId: Id; from: ActivityStageCode; holders: Partial<Record<ActivityStageCode, StartHolder>> }
  | { kind: "schedule"; storeId: Id; input: VisitInput }
  /** visitId null: the visit this run scheduled for the store a step earlier. */
  | { kind: "complete"; storeId: Id; visitId: Id | null; byPersonId: Id; visitedAt: string; checklist: StoreVisit["checklist"] }
  | { kind: "evidence"; storeId: Id; visitId: Id | null; input: Omit<EvidenceInput, "visitId"> };

/** The field merchandiser who covers a store: whoever visited it last, else the first field merchandiser. */
export function merchandiserFor(w: Pick<World, "storeVisits" | "people">, storeId: Id): Id {
  const last = w.storeVisits.filter((v) => v.storeId === storeId).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0];
  return last?.merchandiserId ?? w.people.find((x) => x.role === "field")?.id ?? "";
}

/** The promoted range on a gondola end: every SKU of the brand. Ramadan's Halden Chill range has 5. */
export function rangeSize(w: Pick<World, "skus">, brandId: Id): number {
  return Math.max(1, w.skus.filter((s) => s.brandId === brandId).length);
}

/** The drawn shelf's brand colour, taken from the brand's earlier photos (Halden Chill's amber when it has none). */
export function brandHue(w: Pick<World, "evidence" | "promotions">, brandId: Id): number {
  const ids = new Set(w.promotions.filter((p) => p.brandId === brandId).map((p) => p.id));
  return w.evidence.find((e) => ids.has(e.promotionId))?.photo.brandHue ?? 40;
}

/** A point 10–40 m from the store, the same every time for the same key: where a phone at the shelf would report. */
export function nearStore(store: Pick<Store, "lat" | "lng">, key: string): LatLng {
  const h = hashString(key);
  const angle = ((h % 360) * Math.PI) / 180;
  const metres = 10 + (h % 31);
  const dLat = (metres * Math.cos(angle)) / 111_320;
  const dLng = (metres * Math.sin(angle)) / (111_320 * Math.cos((store.lat * Math.PI) / 180));
  return { lat: Math.round((store.lat + dLat) * 1e6) / 1e6, lng: Math.round((store.lng + dLng) * 1e6) / 1e6 };
}

const DONE_CHECKLIST: StoreVisit["checklist"] = [
  { label: "Display built", done: true },
  { label: "Price tags checked", done: true },
  { label: "Photo captured", done: true }
];

const at = (dayIso: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return shiftIso(dayIso, (h * 60 + m) * 60_000);
};

/**
 * What would have happened in the field by `target`: a verified shelf photo at 12 of the 14 stores (visits spread over
 * the window, Deira this morning), today's visit at Al Barsha still to do, and Mirdif's visit planned for tomorrow.
 * Only what is missing is planned, so running it again (or after an interruption) writes nothing twice.
 */
export function simulationPlan(w: SimWorld, p: Promotion, target: string): SimStep[] {
  const steps: SimStep[] = [];
  const today = `${target.slice(0, 10)}T00:00:00+04:00`;
  const radius = w.policies[0]?.geofenceRadiusM ?? 150;
  const skus = rangeSize(w, p.brandId);
  const hue = brandHue(w, p.brandId);
  if (isTradeActivity(p) && START_STAGES.includes(p.tradeActivity.stageCode)) {
    const holders: Partial<Record<ActivityStageCode, StartHolder>> = {};
    for (const code of START_STAGES) {
      const id = stageAssigneesAt(p, code, w).personIds[0] ?? (code === "ACT.ACCEPT" ? null : p.ownerId);
      if (id !== null) holders[code] = { personId: id, name: w.people.find((x) => x.id === id)?.name ?? id };
    }
    steps.push({ kind: "start", promotionId: p.id, from: p.tradeActivity.stageCode, holders });
  }
  p.storeIds.forEach((storeId, i) => {
    const store = w.stores.find((s) => s.id === storeId);
    if (store === undefined) return;
    const visits = w.storeVisits.filter((v) => v.promotionId === p.id && v.storeId === storeId);
    const rep = visits[0]?.merchandiserId ?? merchandiserFor(w, storeId);
    const plan = (scheduledFor: string, note: string): SimStep => ({ kind: "schedule", storeId, input: { promotionId: p.id, storeId, merchandiserId: rep, scheduledFor, checklist: DONE_CHECKLIST.map((c) => ({ ...c, done: false })), note } });
    if (storeId === ACT9_LIVE_STORE) {
      if (visits.length === 0) steps.push(plan(at(today, "10:30"), PLANNED_NOTE));
      return;
    }
    if (storeId === ACT9_UNVISITED_STORE) {
      if (visits.length === 0) steps.push(plan(at(addDays(today, 1), "10:00"), PLANNED_NOTE));
      return;
    }
    if (w.evidence.some((e) => e.promotionId === p.id && e.storeId === storeId && isUsablePhoto(e, p))) return;
    // Visits spread over the window's first three weeks, never on or after today; Deira was this morning's first stop.
    const day = storeId === ACT9_EARLY_STORE ? today : addDays(p.start, Math.min(1 + (i % 10) * 2, Math.max(0, dubaiDayIndex(Date.parse(today)) - dubaiDayIndex(Date.parse(p.start)) - 1)));
    const scheduledFor = at(day, storeId === ACT9_EARLY_STORE ? "08:30" : ["09:30", "11:00", "14:30"][i % 3]);
    const open = visits.find((v) => v.status === "scheduled") ?? null;
    const done = visits.find((v) => v.status === "completed") ?? null;
    const visitId = done?.id ?? open?.id ?? null;
    if (done === null && open === null) steps.push(plan(scheduledFor, SIMULATED_NOTE));
    const visitTime = done?.visitedAt ?? (open?.scheduledFor ?? scheduledFor);
    if (done === null) steps.push({ kind: "complete", storeId, visitId, byPersonId: rep, visitedAt: shiftIso(visitTime, 5 * 60_000), checklist: DONE_CHECKLIST });
    const point = nearStore(store, `${p.id}|${storeId}`);
    const verdicts: EvidenceVerdict[] = [
      { check: "display", state: "pass", label: "Display present" },
      { check: "skus", state: "pass", label: `SKUs ${skus}/${skus}` },
      { check: "price", state: "pass", label: "Promo price" }
    ];
    steps.push({
      kind: "evidence",
      storeId,
      visitId,
      input: {
        promotionId: p.id,
        storeId,
        capturedBy: { kind: "field", personId: rep },
        capturedAt: shiftIso(visitTime, 20 * 60_000),
        lat: point.lat,
        lng: point.lng,
        geofence: geofenceCheck(point, store, radius).verdict,
        photo: { kind: "illustration", seed: `${SIMULATED_SEED}${p.id}-${storeId}`, display: true, priceTag: "promo", brandHue: hue },
        verdicts,
        // A rules-and-person check, like Joel's own capture (D19 (3)): the AI photo check is a preview until Phase
        // 7, so simulated field activity must never be stored as AI-checked.
        source: "rules",
        aiConfidence: null
      }
    });
  });
  return steps;
}

export interface SimResult {
  visitsPlanned: number;
  visitsCompleted: number;
  photos: number;
  /** Moved into execution on the start date. */
  advanced: boolean;
  /** The recorded moves into execution, as the screen says them, e.g. "Readiness confirmed for Rania Aziz on the start date". */
  moves: string[];
}

/** The recorded moves into execution on the start date, as one sentence ending in a space; empty when none ran. */
export function startMovesText(moves: readonly string[]): string {
  return moves.length === 0 ? "" : `Into execution on the activity's own steps: ${moves.join("; ")}. `;
}

/** One recorded move on the start date, for the step's holder of record; null when the step has no holder to act for. */
async function startMove(s: Pick<Services, "tradeActivities">, id: Id, code: ActivityStageCode, holder: StartHolder | undefined): Promise<{ code: ActivityStageCode; text: string } | null> {
  if (holder === undefined) return null;
  const by = { byPersonId: holder.personId };
  if (code === "ACT.APPROVED") {
    // The Deadline Shepherd's start-date confirmation, as it runs at the start date (design v2 §2.4).
    const moved = await s.tradeActivities.confirm(id, { ...by, agent: "deadline_shepherd" });
    return { code: moved.tradeActivity.stageCode, text: `Start date confirmed by the Deadline Shepherd for ${holder.name}` };
  }
  if (code === "ACT.ACCEPT") {
    const moved = await s.tradeActivities.accept(id, by);
    return { code: moved.tradeActivity.stageCode, text: `Customer acceptance recorded for ${holder.name} (presenter fast-forward)` };
  }
  const moved = await s.tradeActivities.confirmReady(id, by);
  return { code: moved.tradeActivity.stageCode, text: `Readiness confirmed for ${holder.name} on the start date (presenter fast-forward)` };
}

/**
 * Writes the plan through the services, one write at a time (writes are sequential, spec §6). Visits are planned by the
 * promotion's owner; the merchandisers complete them and capture the photos. Every write is integrity-checked.
 */
export async function runSimulation(s: Pick<Services, "execution" | "tradeActivities">, p: Pick<Promotion, "id" | "ownerId">, steps: readonly SimStep[], onStep?: (done: number, total: number) => void): Promise<SimResult> {
  const owner: Actor = { kind: "human", personId: p.ownerId };
  const created = new Map<Id, Id>();
  const result: SimResult = { visitsPlanned: 0, visitsCompleted: 0, photos: 0, advanced: false, moves: [] };
  const visitOf = (step: { storeId: Id; visitId: Id | null }): Id => step.visitId ?? created.get(step.storeId) ?? "";
  for (const [i, step] of steps.entries()) {
    if (step.kind === "start") {
      // Walk Approved → customer acceptance → readiness → execution, one recorded move per step, for its holder of record.
      let code: ActivityStageCode = step.from;
      for (let guard = 0; code !== null && START_STAGES.includes(code) && guard < START_STAGES.length; guard += 1) {
        const m: { code: ActivityStageCode; text: string } | null = await startMove(s, step.promotionId, code, step.holders[code]);
        if (m === null) break;
        result.moves.push(m.text);
        code = m.code;
      }
      result.advanced = code === "ACT.EXEC" || code === "ACT.EXEC_LATE";
    } else if (step.kind === "schedule") {
      const v = await s.execution.scheduleVisit(step.input, owner);
      created.set(step.storeId, v.id);
      result.visitsPlanned += 1;
    } else if (step.kind === "complete") {
      await s.execution.recordVisit(visitOf(step), { byPersonId: step.byPersonId, checklist: step.checklist, note: SIMULATED_NOTE, visitedAt: step.visitedAt });
      result.visitsCompleted += 1;
    } else {
      await s.execution.addEvidence({ ...step.input, visitId: visitOf(step) }, { kind: "human", personId: step.input.capturedBy.personId });
      result.photos += 1;
    }
    onStep?.(i + 1, steps.length);
  }
  return result;
}

// ── The presenter control, shared by the Act 9 card and the guided demo ─────
/** The clock controls the fast-forward needs: the demo clock (tests pass one with a fixed real time). */
export interface PresenterClock {
  now(): number;
  reset(): void;
  fastForward(ms: number): void;
}

/** The engines' asOf for a clock: demo "now" floored to the minute, in canonical Dubai form. */
const asOfFor = (clock: Pick<PresenterClock, "now">) => toDubaiIso(Math.floor(clock.now() / 60_000) * 60_000);

/** Lands the clock on the target instant, unless the demo is already on that day: moving back would put saved work in the future. */
export function moveClockTo(clock: PresenterClock, target: string): void {
  if (asOfFor(clock).slice(0, 10) === target.slice(0, 10)) return;
  clock.reset();
  const delta = Date.parse(target) - clock.now();
  if (delta > 0) clock.fastForward(delta);
}

const SIM_KEYS = ["promotions", "stores", "storeVisits", "evidence", "people", "skus", "policies"] as const;

/** The collections the simulation reads, fresh through the services (never a cached slice). */
export async function readSimWorld(s: Services): Promise<SimWorld> {
  const entries = await Promise.all(SIM_KEYS.map(async (k) => [k, await readCollection(s, k)] as const));
  return Object.fromEntries(entries) as SimWorld;
}

/** What one press did: moved and wrote, or the state that stopped it (nothing changed). */
export type Act9Outcome = { kind: "ran"; promotion: Promotion; target: string; result: SimResult } | Exclude<Act9State, { kind: "ready" }>;

/**
 * The whole Act 9 control, used by the presenter card on Today and Execution and by the guided demo's Act 9 step. When
 * Ramadan is approved it moves the demo clock into the window and writes the simulated field activity, once; otherwise
 * (not approved yet, already there, window over) it changes nothing and says why.
 */
export async function fastForwardIntoAct9(s: Services, clock: PresenterClock, onStep?: (done: number, total: number) => void): Promise<Act9Outcome> {
  const w = await readSimWorld(s);
  const state = act9State(w, asOfFor(clock));
  if (state.kind !== "ready") return state;
  moveClockTo(clock, state.target);
  const result = await runSimulation(s, state.promotion, simulationPlan(w, state.promotion, state.target), onStep);
  return { kind: "ran", promotion: state.promotion, target: state.target, result };
}
