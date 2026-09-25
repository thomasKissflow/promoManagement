// Stock readiness for one promotion (BR12, Act 8): planned store quantities against the simulated ERP's stock, the
// partner's confirmations and receipts, and the Deadline Shepherd (G8, Rules) that reminds at T−1h and locks the window
// at the deadline. Shortfall and receipt variance come from readinessPosition, the Shepherd's decision from
// deadlineShepherd, both run now; the rows themselves are stored records.
import { deadlineShepherd, POLICY_DEFAULTS, policyValue, readinessPosition, type ReadinessPosition, type ShepherdDecision } from "@/domain/engines";
import type { AgentPolicy, Id, Promotion, StoreReadiness, StoreTier, World } from "@/domain/types";
import { formatDateTime, formatDays } from "@/lib/format";
import { toDubaiIso } from "@/lib/time";
import type { Services } from "@/services/contracts";
import { personName } from "./people";

export const READINESS_KEYS = ["promotions", "storeReadiness", "stores", "agentPolicies", "retailPartners", "people"] as const;
export type ReadinessSlice = Pick<World, (typeof READINESS_KEYS)[number]>;

const HOUR = 3_600_000;
const MINUTE = 60_000;

export type WindowPhase = "open" | "reminder" | "locked" | "complete" | "off";

export interface Countdown {
  /** "3 days 9 h", "58 min"; empty once the deadline has passed. */
  left: string;
  /** For a chip: "Closes in 3 days 9 h", "Reminder · closes in 58 min", "Locked". */
  label: string;
  tone: "neutral" | "attention" | "critical" | "proof";
}

/** Time left to a deadline, in the largest two units. */
export function timeLeft(deadline: string, asOf: string): string {
  return durationText(Date.parse(deadline) - Date.parse(asOf));
}

/** A span of time in the largest two units: "3 days 9 h", "1 h 25 min", "1 min"; empty when not positive. */
export function durationText(ms: number): string {
  if (ms <= 0) return "";
  const days = Math.floor(ms / (24 * HOUR));
  const hours = Math.floor((ms % (24 * HOUR)) / HOUR);
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  if (days > 0) return hours > 0 ? `${formatDays(days)} ${hours} h` : formatDays(days);
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  return `${Math.max(1, Math.ceil(ms / MINUTE))} min`;
}

export interface ShepherdView {
  decision: ShepherdDecision;
  phase: WindowPhase;
  countdown: Countdown;
  deadline: string | null;
  /** When the Shepherd reminds: the deadline less the policy's reminder hours. */
  remindAt: string | null;
  reminderHours: number;
  /** The engine's reasons with store names in place of store ids. */
  reasons: string[];
  nonResponders: string[];
  /** "Escalated to Trade Marketing (Rania Aziz): Palmgate Dubai Marina is a tier A store and has not confirmed." */
  escalation: string | null;
}

/** Replaces every store id the engine names with the store's name (reasons read as words, never slugs). */
export function withStoreNames(text: string, stores: ReadonlyArray<{ id: string; name: string }>): string {
  return [...stores].sort((a, b) => b.id.length - a.id.length).reduce((t, s) => t.split(s.id).join(s.name), text);
}

/** The Shepherd's policy when the world has none stored (its defaults apply inside the engine). */
const DEFAULT_POLICY: AgentPolicy = { id: "ap-deadline-shepherd", agent: "deadline_shepherd", enabled: true, values: {} };

export function shepherdView(w: ReadinessSlice, promotionId: Id, asOf: string): ShepherdView {
  const policy = w.agentPolicies.find((a) => a.agent === "deadline_shepherd") ?? DEFAULT_POLICY;
  const decision = deadlineShepherd(promotionId, w, asOf, policy);
  const reminderHours = policyValue(policy, "reminderHours", POLICY_DEFAULTS.deadline_shepherd.reminderHours);
  const deadline = decision.deadline;
  const rows = w.storeReadiness.filter((r) => r.promotionId === promotionId);
  const name = (id: Id) => w.stores.find((s) => s.id === id)?.name ?? id;
  const passed = deadline !== null && Date.parse(asOf) >= Date.parse(deadline);
  const phase: WindowPhase =
    decision.action === "lock" ? "locked" : decision.action === "remind" ? "reminder" : decision.action === "list" ? "open" : !policy.enabled ? "off" : rows.length > 0 && rows.every((r) => r.confirmedQty !== null) ? "complete" : passed ? "locked" : "open";
  const left = deadline === null ? "" : timeLeft(deadline, asOf);
  const countdown: Countdown =
    phase === "locked" || (passed && phase !== "complete")
      ? { left: "", label: "Locked", tone: "critical" }
      : phase === "complete"
        ? { left, label: "Every store confirmed", tone: "proof" }
        : phase === "reminder"
          ? { left, label: `Reminder · closes in ${left}`, tone: "attention" }
          : { left, label: left === "" ? "Locked" : `Closes in ${left}`, tone: left !== "" && Date.parse(deadline ?? asOf) - Date.parse(asOf) <= 24 * HOUR ? "attention" : "neutral" };
  const promo = w.promotions.find((p) => p.id === promotionId);
  const owner = promo !== undefined ? personName(w.people, promo.ownerId) : "the promotion owner";
  const critical = decision.criticalMissingStoreIds.map(name);
  return {
    decision,
    phase,
    countdown,
    deadline,
    remindAt: deadline === null ? null : toDubaiIso(Date.parse(deadline) - reminderHours * HOUR),
    reminderHours,
    reasons: decision.reasons.map((r) => withStoreNames(r, w.stores)),
    nonResponders: decision.nonResponderStoreIds.map(name),
    escalation: decision.escalatedTo === "trade" && critical.length > 0 ? `Escalated to Trade Marketing (${owner}): ${listText(critical)} ${critical.length === 1 ? "is a tier A store and has" : "are tier A stores and have"} not confirmed.` : null
  };
}

function listText(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

export type RowState = "open" | "confirmed" | "received" | "locked";

export interface ReadinessRow {
  record: StoreReadiness;
  storeName: string;
  tier: StoreTier;
  position: ReadinessPosition;
  state: RowState;
}

export interface Redispatch {
  readinessId: Id;
  storeName: string;
  planned: number;
  received: number;
  /** Planned cases not received: what the re-dispatch covers. */
  short: number;
}

export interface ReadinessWindow {
  promotion: Promotion;
  partnerName: string;
  checkedAt: string;
  confirmBy: string;
  rows: ReadinessRow[];
  /** Stores whose planned cases the ERP stock cannot cover (flagged). */
  short: ReadinessRow[];
  shortCases: number;
  confirmed: number;
  received: number;
  locked: boolean;
  redispatch: Redispatch[];
  shepherd: ShepherdView;
}

export function readinessWindow(w: ReadinessSlice, promotionId: Id, asOf: string): ReadinessWindow | null {
  const promotion = w.promotions.find((p) => p.id === promotionId);
  const records = w.storeReadiness.filter((r) => r.promotionId === promotionId);
  if (promotion === undefined || records.length === 0) return null;
  const order = new Map(promotion.storeIds.map((id, i) => [id, i]));
  const confirmBy = records.map((r) => r.confirmBy).sort()[0];
  const locked = Date.parse(asOf) >= Date.parse(confirmBy);
  const rows = [...records]
    .sort((a, b) => (order.get(a.storeId) ?? 99) - (order.get(b.storeId) ?? 99) || a.storeId.localeCompare(b.storeId))
    .map((r) => {
      const store = w.stores.find((s) => s.id === r.storeId);
      const state: RowState = r.receivedQty !== null ? "received" : r.confirmedQty !== null ? "confirmed" : locked ? "locked" : "open";
      return { record: r, storeName: store?.name ?? r.storeId, tier: store?.tier ?? "C", position: readinessPosition(r), state };
    });
  const short = rows.filter((r) => r.position.stockShortfall > 0);
  return {
    promotion,
    partnerName: w.retailPartners.find((p) => p.id === promotion.partnerId)?.name ?? promotion.partnerId,
    checkedAt: records.map((r) => r.checkedAt).sort()[0],
    confirmBy,
    rows,
    short,
    shortCases: short.reduce((a, r) => a + r.position.stockShortfall, 0),
    confirmed: rows.filter((r) => r.record.confirmedQty !== null).length,
    received: rows.filter((r) => r.record.receivedQty !== null).length,
    locked,
    redispatch: rows
      .filter((r) => r.record.redispatchRequested && r.record.receivedQty !== null)
      .map((r) => ({ readinessId: r.record.id, storeName: r.storeName, planned: r.record.plannedQty, received: r.record.receivedQty as number, short: r.record.plannedQty - (r.record.receivedQty as number) })),
    shepherd: shepherdView(w, promotionId, asOf)
  };
}

// ── The partner's quantities and receipts ───────────────────────────────────────
export type QtyInput = { state: "blank" } | { state: "ok"; qty: number } | { state: "invalid" };

/** BR12: a whole number of cases, zero or more (thousands separators allowed). A blank is never a quantity. */
export function parseQty(raw: string): QtyInput {
  const t = raw.trim().replace(/,/g, "");
  if (t === "") return { state: "blank" };
  return /^\d+$/.test(t) ? { state: "ok", qty: Number(t) } : { state: "invalid" };
}

export const QTY_HINT = "A whole number of cases, 0 or more";

export interface EntryPlan {
  ready: Array<{ id: Id; storeName: string; qty: number }>;
  blank: string[];
  invalid: string[];
}

/** Which rows a bulk confirm writes: every row with a valid entry; blanks stay open; any invalid entry blocks the write. */
export function entryPlan(rows: readonly ReadinessRow[], entries: Readonly<Record<Id, string>>): EntryPlan {
  const plan: EntryPlan = { ready: [], blank: [], invalid: [] };
  for (const r of rows) {
    const q = parseQty(entries[r.record.id] ?? "");
    if (q.state === "ok") plan.ready.push({ id: r.record.id, storeName: r.storeName, qty: q.qty });
    else if (q.state === "blank") plan.blank.push(r.storeName);
    else plan.invalid.push(r.storeName);
  }
  return plan;
}

/** The quantity form starts at each open store's planned cases; the receipt form at each confirmed store's confirmed cases. */
export function initialEntries(rows: readonly ReadinessRow[], step: "quantities" | "receipt"): Record<Id, string> {
  return Object.fromEntries(
    rows.filter((r) => (step === "quantities" ? r.state === "open" : r.state === "confirmed")).map((r) => [r.record.id, String(step === "quantities" ? r.record.plannedQty : (r.record.confirmedQty ?? r.record.plannedQty))])
  );
}

/** One write per store, in order (writes to one record are sequential; these are one promotion's rows). */
export async function confirmQuantities(s: Services, plan: EntryPlan, byPersonId: Id): Promise<number> {
  for (const item of plan.ready) await s.execution.confirmReadiness(item.id, { byPersonId, confirmedQty: item.qty });
  return plan.ready.length;
}

export async function recordReceipts(s: Services, plan: EntryPlan, byPersonId: Id): Promise<number> {
  for (const item of plan.ready) await s.execution.recordReceipt(item.id, { byPersonId, receivedQty: item.qty });
  return plan.ready.length;
}

export function redispatchText(r: Redispatch): string {
  return `${r.storeName} received ${r.received.toLocaleString("en-US")} of ${r.planned.toLocaleString("en-US")} cases: ${r.short.toLocaleString("en-US")} cases short. Re-dispatch requested from Crescent Bay.`;
}

export function deadlineText(iso: string): string {
  return `${formatDateTime(iso)} Dubai time`;
}

// ── The partner's windows ───────────────────────────────────────────────────────
export interface PartnerWindow {
  promotionId: Id;
  promotionName: string;
  stores: number;
  unconfirmed: number;
  confirmBy: string;
  checkedAt: string;
  open: boolean;
  countdown: Countdown;
  phase: WindowPhase;
}

/** The partner's readiness windows: open ones first (most recently checked first), then closed ones, newest first. */
export function partnerWindows(w: ReadinessSlice, partnerId: Id, asOf: string): PartnerWindow[] {
  const promos = w.promotions.filter((p) => p.partnerId === partnerId && w.storeReadiness.some((r) => r.promotionId === p.id));
  return promos
    .map((p) => {
      const rows = w.storeReadiness.filter((r) => r.promotionId === p.id);
      const confirmBy = rows.map((r) => r.confirmBy).sort()[0];
      const checkedAt = rows.map((r) => r.checkedAt).sort()[0];
      const shepherd = shepherdView(w, p.id, asOf);
      return { promotionId: p.id, promotionName: p.name, stores: rows.length, unconfirmed: rows.filter((r) => r.confirmedQty === null).length, confirmBy, checkedAt, open: Date.parse(asOf) < Date.parse(confirmBy), countdown: shepherd.countdown, phase: shepherd.phase };
    })
    .sort((a, b) => Number(b.open) - Number(a.open) || b.checkedAt.localeCompare(a.checkedAt) || a.promotionId.localeCompare(b.promotionId));
}
