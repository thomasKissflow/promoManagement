// World → Kissflow rows: the seeding map (tooling/kf/seed/mapping.mjs, backend worktree) carried into the app, so the
// write side sends exactly what seeding stored and the reader (inverse.ts) reads it back. Field ids, value transforms,
// vocabularies and derived figures follow the map one for one; a change to either must be made in both.
//
// Dates: the app's World is shifted onto today (hydrate applies the demo clock's whole-day offset); Kissflow holds the
// design-date world. `designView` un-shifts every collection it serves by the same offset, so every Date, DateTime and
// every instant inside a JSON field goes back in the unshifted frame. DateTime values are UTC without milliseconds.
//
// Derived figures (D15: no runtime aggregates) come from the app's own 2C engines, computed on the same view, the way
// export-seed.mjs computed them for the seed. They are marked `derived`: when a process step does not let one be
// written, it is left for the step that does (seeding's accepted step-scope drops), never refused.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { activityGroup, authorityForPromotion, claimPackFigures, envelopePosition, executionStatus, hasApproval, matchClaimLine, pendingStep, planStanding, settlesMoney, thresholdsFromPolicy, upliftReview } from "@/domain/engines";
import type { CollectionKey, World } from "@/domain/types";
import { shiftWorld } from "@/seed/shift";
import { stepByCode } from "./blueprint";
import { FLOWS, type FlowKey } from "./flows";
import { ACTIVITY_LABELS, ACTIVITY_LIST_VALUES, AGREEMENT_LIST_VALUES, CHANGE_LABELS, CHANGE_LIST_VALUES, DEDUCTION_LIST_VALUES, POSTING_LABELS } from "@/domain/types";
import { DISTRIBUTOR_NAME, V } from "./vocab";

type Rec = any;

/** A value on its way to Kissflow. References stay symbolic (flow + business key) until the writer resolves them. */
export type KfValue = string | number | boolean | string[] | { $ref: { flow: FlowKey; key: string } } | { $kfId: { flow: FlowKey; key: string } } | KfUsers;
/**
 * A User or MultiUser value (the trade activity's approver fields): PG Person ids, resolved to Kissflow users by the
 * writer (the person's Kissflow_User_Id, else the session user, else the item's creator: in the one-account demo every
 * cast member is the presenter, D30). `single` is a User field ({ _id }); otherwise a MultiUser field ([{ _id }]).
 */
export interface KfUsers {
  $users: string[];
  single: boolean;
}
export const isKfUsers = (v: unknown): v is KfUsers => v !== null && typeof v === "object" && "$users" in v;

export interface FwdRow {
  flow: FlowKey;
  /** The business key the reader's id map uses for this row (hydrate/inverse businessIdOf). */
  key: string;
  fields: Record<string, KfValue>;
  /** Field ids whose value is a derived figure (may wait for its step; never refused). */
  derived: Set<string>;
  /** The World record the row came from. */
  source: { collection: CollectionKey; id: string };
}

// ── the view the map reads: un-shifted lazily, per collection, with the engines' derived figures cached ─────────
export interface View {
  all(c: CollectionKey): Rec[];
  get(c: CollectionKey, id: string | null | undefined): Rec | undefined;
  d: Derived;
}
interface Derived {
  authority(p: Rec): any;
  envelope(id: string): any;
  match(lineId: string): any;
  execution(pid: string): any;
  claimPack(id: string): any;
  uplift(pid: string): any;
}

export function designView(world: World, offsetMs: number): View {
  const cache = new Map<CollectionKey, Rec[]>();
  const index = new Map<CollectionKey, Map<string, Rec>>();
  const all = (c: CollectionKey): Rec[] => {
    let v = cache.get(c);
    if (v === undefined) {
      v = offsetMs === 0 ? (world[c] as Rec[]) : (shiftWorld({ [c]: world[c] as Rec[] }, -offsetMs, offsetMs)[c] as Rec[]);
      cache.set(c, v);
    }
    return v;
  };
  const get = (c: CollectionKey, id: string | null | undefined): Rec | undefined => {
    if (id === null || id === undefined) return undefined;
    let m = index.get(c);
    if (m === undefined) {
      m = new Map(all(c).map((r: Rec) => [r.id, r]));
      index.set(c, m);
    }
    return m.get(id);
  };
  const w = new Proxy({} as World, { get: (_t, k) => (typeof k === "string" ? all(k as CollectionKey) : undefined) });
  const memo = <T>(fn: (k: string) => T) => {
    const m = new Map<string, T | undefined>();
    return (k: string): T | undefined => {
      if (!m.has(k)) {
        try {
          m.set(k, fn(k));
        } catch {
          m.set(k, undefined); // an engine that cannot compute leaves the figure blank, as export-seed.mjs did
        }
      }
      return m.get(k);
    };
  };
  const auth = memo((pid) => authorityForPromotion(get("promotions", pid), w));
  const d: Derived = {
    authority: (p) => auth(p.id),
    envelope: memo((id) => envelopePosition(get("supportEnvelopes", id), w, { thresholds: thresholdsFromPolicy(all("policies")[0]) })),
    match: memo((lineId) => matchClaimLine(w, lineId)),
    execution: memo((pid) => {
      const x = executionStatus(get("promotions", pid), all("evidence"), all("storeVisits"));
      return { total: x.total, verified: x.verifiedStoreIds.length, issues: x.issues.length };
    }),
    claimPack: memo((id) => claimPackFigures(w, id)),
    uplift: memo((pid) => upliftReview(w, pid))
  };
  return { all, get, d };
}

// ── value transforms (mapping.mjs TRANSFORMS) ───────────────────────────────────────────────────────────────────
const CANONICAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+04:00$/;
type Get = (r: Rec, c: View) => unknown;
interface Spec {
  t: "text" | "num" | "pct" | "date" | "dt" | "bool" | "list" | "multi" | "ref" | "kfid" | "users";
  single?: boolean;
  get: Get;
  aed?: boolean;
  map?: Record<string, string>;
  flow?: FlowKey;
  derived?: boolean;
}
const at = (g: string | Get): Get => (typeof g === "string" ? (r) => r[g] : g);
const text = (g: string | Get): Spec => ({ t: "text", get: at(g) });
const num = (g: string | Get): Spec => ({ t: "num", get: at(g) });
const aed = (g: string | Get): Spec => ({ t: "num", aed: true, get: at(g) });
const pct = (g: string | Get): Spec => ({ t: "pct", get: at(g) });
const date = (g: string | Get): Spec => ({ t: "date", get: at(g) });
const dt = (g: string | Get): Spec => ({ t: "dt", get: at(g) });
const bool = (g: string | Get): Spec => ({ t: "bool", get: at(g) });
const list = (g: string | Get, map?: Record<string, string>): Spec => ({ t: "list", get: at(g), map });
/** A Multiselect: an array of keys → the list items (Kissflow takes a string array); empty is blank. */
const multi = (g: string | Get, map: Record<string, string>): Spec => ({ t: "multi", get: at(g), map });
const ref = (flow: FlowKey, g: string | Get): Spec => ({ t: "ref", flow, get: at(g) });
const kfid = (flow: FlowKey, g: string | Get): Spec => ({ t: "kfid", flow, get: at(g) });
const constant = (s: Spec, value: unknown): Spec => ({ ...s, get: () => value });
/** PG Person ids → a User (single) or MultiUser field. */
const users = (g: string | Get, single = false): Spec => ({ t: "users", get: at(g), single });
const derived = (s: Spec): Spec => ({ ...s, derived: true });

/** Canonical Dubai ISO → UTC "YYYY-MM-DDTHH:mm:ssZ" (Kissflow refuses milliseconds). */
export const kfDateTime = (iso: string): string => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");

function transform(s: Spec, v: unknown, c: View): KfValue | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  switch (s.t) {
    case "text": {
      const t = String(v).trim();
      return t === "" ? undefined : t;
    }
    case "num": {
      const n = Number(v);
      if (!Number.isFinite(n)) return undefined;
      return s.aed ? Math.round(n * 100) / 100 : n;
    }
    case "pct": {
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(n * 100 * 100) / 100 : undefined;
    }
    case "bool":
      return Boolean(v);
    case "date":
      return typeof v === "string" && CANONICAL.test(v) ? v.slice(0, 10) : undefined;
    case "dt":
      return typeof v === "string" && CANONICAL.test(v) ? kfDateTime(v) : undefined;
    case "list": {
      const out = s.map ? s.map[String(v)] : String(v);
      return out === undefined ? undefined : out;
    }
    case "multi": {
      if (!Array.isArray(v)) return undefined;
      const out = v.map((x) => s.map?.[String(x)]).filter((x): x is string => x !== undefined);
      return out.length === 0 ? undefined : out;
    }
    case "users": {
      const ids = (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && x !== "");
      return ids.length === 0 ? undefined : { $users: [...new Set(ids)], single: s.single === true };
    }
    case "ref":
    case "kfid": {
      const key = businessKeyOf(s.flow as FlowKey, String(v), c);
      if (key === undefined) return undefined;
      return s.t === "ref" ? { $ref: { flow: s.flow as FlowKey, key } } : { $kfId: { flow: s.flow as FlowKey, key } };
    }
  }
}

/** A World id → the business key its Kissflow row carries (SKUs are keyed by their code; everything else by its id). */
export function businessKeyOf(flow: FlowKey, worldId: string, c: View): string | undefined {
  if (flow === "sku") return c.get("skus", worldId)?.code ?? worldId;
  return worldId;
}

// ── helpers the map shares ───────────────────────────────────────────────────────────────────────────────────────
const C = V.config;
/** "<World id> · <name>": a configuration row's title carries its id first (the record-flow convention, inverse leadId). */
const titled = (g: string | Get): Get => (r, c) => `${r.id} · ${at(g)(r, c) ?? ""}`;
/** A notification recipient in words, for the rule's Recipients_Summary (Recipients_JSON is the source). */
function recipientLabel(x: Rec): string {
  switch (x.kind) {
    case "level_approvers": return typeof x.level === "number" ? `Level ${x.level} approvers` : `${x.level === "current" ? "Current" : "Previous"} level approvers`;
    case "principal_contacts": return x.contactRole ? `Principal ${x.contactRole} contacts` : "Principal contacts";
    case "role_queue": return `${x.role === "finance" ? "Finance" : "Claims"} queue`;
    default: return String(x.kind).replace(/_/g, " ").replace(/^./, (ch: string) => ch.toUpperCase());
  }
}
const sum = (xs: unknown[]): number => xs.reduce<number>((a, b) => a + (Number(b) || 0), 0);
const actorName = (a: Rec, c: View): string | undefined => (a?.kind === "human" ? c.get("people", a.personId)?.name : a?.kind === "agent" ? (V.agent as Rec)[a.agent] : undefined);
const STAGE_ORDER = ["proposal", "budget", "build", "approve", "publish", "readiness", "execute", "claim", "settle", "review", "closed"];
/**
 * How far a plan has come, for the legacy-era derived fields (authority from "build", execution figures from
 * "readiness"). A trade activity reads its stage code (D62, fix-1): build once submitted (anything but a draft never
 * sent), readiness from Store readiness on (in market and after). Only a record with no trade-activity fields reads its stored stage.
 */
const reached = (p: Rec, stage: "build" | "readiness"): boolean => {
  if (p.tradeActivity === undefined) return STAGE_ORDER.indexOf(p.stage) >= STAGE_ORDER.indexOf(stage);
  if (stage === "build") return planStanding(p) !== "draft";
  const g = activityGroup(p);
  return p.tradeActivity.stageCode === "ACT.READY" || g === "in_market" || g === "finance" || g === "posting" || g === "principal_acceptance" || g === "review" || g === "closed";
};
const lastIssue = (v: Rec) => [...(v.updates ?? [])].reverse().find((u: Rec) => u.issue)?.issue;
const termsOf = (pid: string, c: View) => c.all("tradeTerms").find((t: Rec) => t.promotionId === pid);
const paymentOf = (packId: string, c: View) => c.all("paymentConfirmations").find((p: Rec) => p.claimPackId === packId);
/** GATE-13: a New Envelope request with no envelope yet stands on a Requested PG Support Envelope row (kept when rejected). */
export const isRequestedNewEnvelope = (r: Rec): boolean => r.kind === "new" && !r.envelopeId && r.status !== "approved";
export const requestedEnvelopeId = (r: Rec): string => `env-${String(r.id).toLowerCase()}`;
const requestedBudget = (r: Rec, c: View) => {
  const fy = `FY${String(r.periodStart).slice(2, 4)}`;
  return c.all("tradeBudgets").find((b: Rec) => b.principalId === r.principalId && b.fiscalYear === fy) ?? c.all("tradeBudgets").find((b: Rec) => b.principalId === r.principalId);
};
const recFlow: Record<string, FlowKey> = {
  promotion: "promotion", promotionLine: "promotionLine", envelope: "supportEnvelope", envelopeRequest: "envelopeRequest", tradeTerms: "promotion", storeReadiness: "storeReadiness", storeVisit: "storeVisit",
  evidence: "evidence", claim: "claim", claimLine: "claimLine", dispute: "dispute", settlement: "settlement", creditNote: "settlement", claimPack: "claimPack", scorecard: "scorecard", recommendation: "promotion",
  agentPolicy: "policy", agentRun: "agentRun", aiOutput: "aiOutput",
  legalEntity: "legalEntity", salesUnit: "salesUnit", activityType: "activityType", approvalRule: "authorityMatrix", directoryRow: "approverDirectory", delegation: "delegation",
  notificationRule: "notificationRule", notification: "notificationLog", stageMapRow: "stageMap", taxClass: "taxClass", glAccount: "glAccount", postingRule: "postingRule",
  principalMargin: "principalMargin", disputeRoute: "disputeRoute", policySetting: "policy",
  principal: "principal", retailPartner: "retailPartner", person: "person",
  agreement: "agreement", rebateSettlement: "rebateSettlement"
};
const recType: Record<string, string | undefined> = {
  promotion: "Promotion", promotionLine: "Promotion Line", envelope: "Support Envelope", envelopeRequest: "Envelope Request", tradeTerms: "Promotion", storeReadiness: "Store Readiness", storeVisit: "Store Visit",
  evidence: "Evidence", claim: "Claim", claimLine: "Claim Line", dispute: "Dispute", settlement: "Settlement", creditNote: "Settlement", claimPack: "Claim Pack", scorecard: "Scorecard", recommendation: "Promotion",
  agentPolicy: "Policy", agentRun: undefined, aiOutput: undefined,
  legalEntity: "Legal Entity", salesUnit: "Sales Unit", activityType: "Activity Type", approvalRule: "Approval Rule", directoryRow: "Approver Directory", delegation: "Delegation",
  notificationRule: "Notification Rule", notification: undefined, stageMapRow: "Stage Map", taxClass: "Tax Class", glAccount: "GL Account", postingRule: "Posting Rule",
  principalMargin: "Principal Margin", disputeRoute: "Dispute Route", policySetting: "Policy",
  principal: "Principal", retailPartner: "Customer Account", person: "Person"
};
/** The host record id of a RecordRef (terms and recommendations live on the promotion, credit notes on the settlement). */
function recHost(ref: Rec, c: View): string | undefined {
  if (!ref) return undefined;
  switch (ref.kind) {
    case "tradeTerms": return c.get("tradeTerms", ref.id)?.promotionId;
    case "creditNote": return c.get("creditNotes", ref.id)?.settlementId;
    case "recommendation": {
      const r = c.get("nextCycleRecommendations", ref.id);
      return r?.createdPromotionId ?? r?.sourcePromotionId;
    }
    case "agentPolicy": return undefined;
    default: return ref.id;
  }
}
const recordFields = (getRef: (r: Rec, c: View) => Rec) => ({
  Record_Type: list((r, c) => recType[getRef(r, c)?.kind] ?? undefined),
  Record_Id: { t: "kfid", get: (r: Rec, c: View) => recHost(getRef(r, c), c), flowOf: (r: Rec, c: View) => recFlow[getRef(r, c)?.kind] } as Spec & { flowOf: (r: Rec, c: View) => FlowKey | undefined },
  Record_Number: text((r, c) => getRef(r, c)?.id)
});

// ── derived statuses (mapping.mjs) ───────────────────────────────────────────────────────────────────────────────
export function claimLineStatus(l: Rec, c: View): string {
  const settled = sum(c.all("settlements").filter((s: Rec) => settlesMoney(s)).flatMap((s: Rec) => s.allocations).filter((a: Rec) => a.lineId === l.id).map((a: Rec) => a.amount));
  const decided = l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount;
  const m = c.all("matchResults").find((x: Rec) => x.claimLineId === l.id);
  if (l.disputedAmount > 0) return "Disputed";
  if (settled > 0 && settled >= l.acceptedAmount && decided >= l.claimedAmount) return "Settled";
  if (decided >= l.claimedAmount && l.recoveredAmount > 0) return "Recovered";
  if (decided >= l.claimedAmount && l.writtenOffAmount > 0 && l.acceptedAmount === 0) return "Written Off";
  if (decided >= l.claimedAmount) return "Accepted";
  if (m?.agentDecision === "escalated") return "Exception";
  if (m) return "Matched";
  return "Submitted";
}
function matchOutcome(lineId: string, c: View): string | undefined {
  const m = c.d.match(lineId);
  if (!m) return undefined;
  if (m.duplicateOfLineId) return "Duplicate";
  const states = Object.values(m.checks);
  if (states.includes("fail")) return "Mismatch";
  if (states.every((s) => s === "pass")) return m.calc.variance === 0 ? "Matched" : "Within Tolerance";
  return "Needs Review";
}
function readinessStatus(r: Rec): string {
  if (r.redispatchRequested) return "Re-dispatched";
  if (r.receivedQty !== null && r.confirmedQty !== null && r.receivedQty !== r.confirmedQty) return "Adjusted";
  if (r.receivedQty !== null) return "Ready";
  if (r.confirmedQty !== null) return "Confirmed";
  if (r.erpStockQty < r.plannedQty) return "Shortfall Flagged";
  return "Checked";
}
function evidenceVerdict(e: Rec): string {
  if (e.source === "pending") return "Pending";
  const s = e.verdicts.map((v: Rec) => v.state);
  return s.includes("fail") ? "Rejected" : s.includes("warn") ? "Needs Review" : "Verified";
}
function promoLineSums(pid: string, c: View): { claimed?: number; settled?: number; recovered?: number; writtenOff?: number } {
  const live = new Set(c.all("claims").filter((x: Rec) => x.status !== "void").map((x: Rec) => x.id));
  const lines = c.all("claimLines").filter((l: Rec) => l.promotionId === pid && live.has(l.claimId));
  if (!lines.length) return {};
  const ids = new Set(lines.map((l: Rec) => l.id));
  return {
    claimed: sum(lines.map((l: Rec) => l.claimedAmount)),
    settled: sum(c.all("settlements").filter((s: Rec) => settlesMoney(s)).flatMap((s: Rec) => s.allocations).filter((a: Rec) => ids.has(a.lineId)).map((a: Rec) => a.amount)),
    recovered: sum(lines.map((l: Rec) => l.recoveredAmount)),
    writtenOff: sum(lines.map((l: Rec) => l.writtenOffAmount))
  };
}
function claimSums(claimId: string, c: View) {
  const lines = c.all("claimLines").filter((l: Rec) => l.claimId === claimId);
  return { accepted: sum(lines.map((l: Rec) => l.acceptedAmount)), disputed: sum(lines.map((l: Rec) => l.disputedAmount)), recovered: sum(lines.map((l: Rec) => l.recoveredAmount)), writtenOff: sum(lines.map((l: Rec) => l.writtenOffAmount)) };
}
const POLICY_KEYS: Record<string, { name: string; scope: string; unit: string }> = {
  claimTolerancePct: { name: "Claim tolerance", scope: "Claims", unit: "share (0-1)" },
  evidenceCoverageThreshold: { name: "Evidence coverage threshold", scope: "Evidence", unit: "share (0-1)" },
  straightThroughConfidence: { name: "Straight-through minimum confidence", scope: "Claims", unit: "share (0-1)" },
  straightThroughValueLimit: { name: "Straight-through value limit", scope: "Claims", unit: "AED" },
  intakeConfidenceMin: { name: "Claim intake minimum confidence", scope: "Claims", unit: "share (0-1)" },
  disputeSlaDays: { name: "Dispute SLA", scope: "Disputes", unit: "days" },
  envelopeWarnPct: { name: "Envelope warning share", scope: "Budget", unit: "share (0-1)" },
  envelopeHoldPct: { name: "Envelope hold share", scope: "Budget", unit: "share (0-1)" },
  geofenceRadiusM: { name: "Geofence radius", scope: "Evidence", unit: "m" },
  readinessReminderHours: { name: "Readiness reminder", scope: "Readiness", unit: "hours" },
  evidenceChaseDaysBefore: { name: "Evidence chase lead time", scope: "Evidence", unit: "days" }
};
const AGENT_TAG: Record<string, string> = { claim_intake: "AI + rules", exception_worker: "AI + rules", straight_through_settler: "Rules", principal_reporter: "AI + rules", next_cycle_planner: "AI + rules", budget_guardian: "AI + rules", evidence_chaser: "Rules", deadline_shepherd: "Rules" };
const PACK_LINE_STATUS: Record<string, string> = { draft: "Included", submitted: "Included", confirmed: "Confirmed", paid: "Confirmed", disputed: "Disputed", withdrawn: "Excluded" };

// ── the trade activity (rebase T2.1 fields; runs/promotion-governance/TRADE-ACTIVITY.md) ──────────────────────────
const AL = ACTIVITY_LABELS;
/** A trade-activity value, or nothing on a record without trade-activity fields. */
const ta = (fn: (t: Rec, r: Rec, c: View) => unknown): Get => (r, c) => (r.tradeActivity ? fn(r.tradeActivity, r, c) : undefined);
const tl = (fn: (t: Rec, r: Rec, c: View) => unknown): Get => (r, c) => (r.tradeLine ? fn(r.tradeLine, r, c) : undefined);
/** A deduction value (PG Claim = PG Deduction), or nothing on a claim from before the rebase. */
const dd = (fn: (d: Rec, r: Rec, c: View) => unknown): Get => (r, c) => (r.deduction ? fn(r.deduction, r, c) : undefined);
/** A posting set value (PG Settlement = PG Posting Set), or nothing on a legacy settlement. */
const ps = (fn: (p: Rec, r: Rec, c: View) => unknown): Get => (r, c) => (r.postingSet ? fn(r.postingSet, r, c) : undefined);
/** PG Yes No. */
const yn = (g: Get): Spec => ({ t: "list", get: (r, c) => { const v = g(r, c); return v === undefined || v === null ? undefined : v === true ? "Yes" : "No"; } });
const yesOnly = (g: Get): Spec => ({ t: "list", get: (r, c) => (g(r, c) === true ? "Yes" : undefined) });
/** Stage codes past finance review: an item there went to posting (the compatibility walk writes Send to posting there). */
const PAST_FINANCE = new Set(["ACT.POST_APPR", "ACT.ERP", "ACT.P_ACCEPT", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA", "ACT.REVIEW", "ACT.DONE"]);
// D57: one list map, five values (the "Claim or co-funding change" outcome writes Claim change and/or Co-funding change).
const FINANCE_DECISION: Record<string, string> = ACTIVITY_LIST_VALUES.financeDecision;
const PRINCIPAL_CHECKPOINT: Record<string, string> = { pre_plan: "Pre-plan", post_approval: "Post-approval", both: "Both" };
const ENGAGEMENT: Record<string, string> = { portal: "Portal", notify_only: "Offline" };
const PRINCIPAL_DECISION: Record<string, string> = { approved: "Approve", disputed: "Dispute" };
const PRINCIPAL_ACCEPTANCE: Record<string, string> = { accepted: "Accept", disputed: "Dispute" };
const LINK_STATUS: Record<string, string> = { proposed: "Proposed", applied: "Applied", blocked: "Blocked" };
/** The marker a void claim carries on the PG Deduction graph, where Reject is hidden (P7): it is completed with this note. */
export const VOID_MARK = "[VOID]";
/** Routing_JSON: what the hash covers (the snapshot) plus the facts re-verification replays and the per-level notes. */
export const routingJson = (r: Rec): string | undefined =>
  r.routing ? JSON.stringify({ snapshot: r.routing.snapshot, inputs: r.routing.inputs, routedAt: r.routing.routedAt, trigger: r.routing.trigger, levelNotes: r.routing.levelNotes }) : undefined;
/** A never-submitted draft cannot be withdrawn or rejected in Kissflow: retiring it re-titles it "[RETIRED] …" (design §2.4 draft retire). */
export const isRetiredDraft = (r: Rec): boolean => r.tradeActivity !== undefined && r.tradeActivity.stageCode === "ACT.CANCELLED" && r.submittedAt === null && (r.status === "withdrawn" || r.status === "rejected");
const level = (n: number) => ({
  [`Level_${n}_Approver`]: users(ta((t) => t.levels[n - 1]?.approverIds)),
  [`Level_${n}_Escalation`]: users(ta((t) => t.levels[n - 1]?.escalationIds)),
  // The stamps and the SLA flag are written at the level's own step (a resubmit cannot clear them before): they wait.
  [`Level_${n}_Approved_By`]: derived(users(ta((t) => t.levels[n - 1]?.approvedById), true)),
  [`Level_${n}_Approved_On`]: derived(date(ta((t) => t.levels[n - 1]?.approvedAt))),
  [`SLA_Breached_L${n}`]: derived(yn(ta((t) => (t.routing ? t.levels[n - 1]?.slaBreached === true : undefined))))
});
const TRADE_ACTIVITY_FIELDS: Record<string, Spec> = {
  // Scope
  Legal_Entity: ref("legalEntity", ta((t) => t.legalEntityId)), Sales_Unit: ref("salesUnit", ta((t) => t.salesUnitId)), Account_Level: list(ta((t) => t.accountLevel), AL.accountLevel),
  Customer_Group: list(ta((t) => t.customerGroup), C.customerGroup), Outlet_Class: list(ta((t) => t.outletClass), C.outletClass), Settlement_Account: text(ta((t) => t.settlementAccount)), Currency_Code: text(ta((t) => t.currency)),
  // Classification
  Activity_Type: ref("activityType", ta((t) => t.activityTypeId)), Activity_Class: text(ta((t) => (C.activityClass as Rec)[t.activityClass])), Activity_Type_Name: text(ta((t) => t.activityTypeName)),
  Posting_Class: list(ta((t) => t.postingClass), C.postingClass),
  // Commercial terms
  Planned_Tax: aed(ta((t) => t.plannedTax)), Planned_Spend_Incl_Tax: aed(ta((t) => t.plannedSpendInclTax)), Principal_Cofunding_Pct: num(ta((t) => t.cofundingPct)), Principal_Reference: text(ta((t) => t.principalReference)),
  Is_Sell_Out: bool(ta((t) => (t.isSellOut ? true : undefined))), Supporting_Document_Ref: text(ta((t) => t.supportingDocumentRef)), Bulk_Batch: text(ta((t) => t.bulkBatch)), Bulk_Sequence: num(ta((t) => t.bulkSequence)),
  // Checkpoints (routing writes the funds and principal flags)
  Principal_Checkpoint: list(ta((t) => t.principalCheckpoint), PRINCIPAL_CHECKPOINT), Principal_Workspace: yn(ta((t) => t.principalWorkspace)), Customer_Engagement: list(ta((t) => t.customerEngagement), ENGAGEMENT),
  Readiness_Required: yn(ta((t) => t.readinessRequired)), Review_Required: yn(ta((t) => t.reviewRequired)),
  Funds_Review_Required: yn(ta((t) => t.routing?.fundsReview === true)), Principal_Approval_Required: yn(ta((t) => t.routing?.principalStep === true)),
  // Approvers and the routing of record
  ...level(1), ...level(2), ...level(3), ...level(4),
  Approval_SLA_Days: derived(num(ta((t, _r, c) => (t.routing ? c.all("policySettings").find((x: Rec) => x.key === "sla.approvalDays")?.value : undefined)))),
  Routing_JSON: text(ta((t) => routingJson(t))), Routing_Hash: text(ta((t) => t.routing?.hash)), Routing_Explanation: text(ta((t) => t.routing?.explanation)),
  No_Match_Levels: text(ta((t) => (t.routing && t.routing.noMatchLevels.length > 0 ? t.routing.noMatchLevels.join(", ") : undefined))),
  Finance_Reviewer: users(ta((t) => t.financeReviewerIds)), Posting_Approver: users(ta((t) => t.postingApproverIds)),
  // Stage control (Stage_Code is a text copy: Kissflow's own step is the truth; it is written where the step allows)
  Stage_Code: derived(text(ta((t) => t.stageCode))), Activity_Status: list(ta((t) => t.activityStatus), AL.activityStatus),
  Send_Back_Count: derived(num(ta((t) => (t.sendBackCount > 0 ? t.sendBackCount : undefined)))), Revision_Round: derived(num(ta((t) => (t.revisionRound > 0 ? t.revisionRound : undefined)))),
  Proof_Due_Date: derived(date(ta((t) => t.proofDueAt))),
  // Principal approval
  Principal_Decision: list(ta((t) => t.principalDecision?.outcome), PRINCIPAL_DECISION), Principal_Decision_Reason: text(ta((t) => t.principalDecision?.reason)),
  // Cancellation (Phase 4 writes the branch; Agreement_Issued is set at ACT.APPROVED)
  Activity_Cancelled: derived(yesOnly(ta((t) => t.cancellation.activityCancelled))), Cancellation_Reason: derived(text(ta((t) => (t.cancellation.activityCancelled ? t.cancellation.cancellationReason : undefined)))),
  Cancel_Final_Actor: derived(users(ta((t) => t.cancellation.cancelFinalActorId), true)), Agreement_Issued: derived(yesOnly(ta((t) => t.agreementIssued))),
  // Phase 4: a cancel applied through a change request (Cancel_Raised_Stage set; the request itself is the link, D125:
  // Cancel_Request stays blank) and the revise flag and scope (written at Approved; the goto takes the item back to level 1).
  Cancel_Raised_By: users(ta((t) => (t.cancellation.cancelRaisedStage ? t.cancellation.cancelRaisedById : undefined)), true),
  Cancel_Raised_On: date(ta((t) => (t.cancellation.cancelRaisedStage ? t.cancellation.cancelRaisedAt : undefined))),
  Cancel_Raised_Stage: text(ta((t) => t.cancellation.cancelRaisedStage ?? undefined)),
  Cancel_Phase: list(ta((t) => (t.cancellation.cancelRaisedStage ? t.cancellation.cancelPhase : undefined)), AL.cancelPhase),
  Cancel_Approver: users(ta((t) => (t.cancellation.cancelRaisedStage && t.cancellation.cancelApproverIds.length > 0 ? t.cancellation.cancelApproverIds : undefined))),
  Revise_Requested: yn(ta((t) => t.reviseRequested)), Revision_Scope: list(ta((t) => (t.reviseRequested === undefined ? undefined : t.revisionScope)), AL.revisionScope),
  // Deduction link and finance (Phase 3); past finance review the compatibility walk records Send to posting
  Claim_Source: list(ta((t) => t.deduction.claimSource), AL.claimSource),
  Finance_Decision: derived(multi(ta((t) => (t.finance.financeDecision.length > 0 ? t.finance.financeDecision : PAST_FINANCE.has(t.stageCode) ? ["send_to_posting"] : undefined)), FINANCE_DECISION)),
  // Phase 3 (T3.3). Each is written by the service of its step (P10); history on items already past that step waits in
  // the writer's SOFT set (D64).
  Proof_Overdue: yesOnly(ta((t) => t.proofOverdue === true)),
  Claim_Total_Gross: aed(ta((t) => t.finance.claimTotalGross)), Claim_Base: aed(ta((t) => t.finance.claimBase)), Claim_Tax: aed(ta((t) => t.finance.claimTax)),
  Deduction: ref("claim", ta((t) => t.deduction.deductionId)), Statement_Reference: text(ta((t) => t.deduction.statementReference)), Statement_Amount: aed(ta((t) => t.deduction.statementAmount)),
  Deduction_Claim_Amount: aed(ta((t) => t.deduction.deductionClaimAmount)), Deduction_Proof_Ref: text(ta((t) => t.deduction.deductionProofRef)), Deduction_Invoice_No: text(ta((t) => t.deduction.deductionInvoiceNo)),
  Deduction_Contract_No: text(ta((t) => t.deduction.deductionContractNo)), Unrecognised_Description: text(ta((t) => t.deduction.unrecognisedDescription)),
  Cofunding_Initial: num(ta((t) => t.cofundingInitial)), Finance_Comments: text(ta((t) => t.finance.financeComments)), Comments_For_Principal: text(ta((t) => t.finance.commentsForPrincipal)),
  Principal_Origin: list(ta((t) => t.finance.principalOrigin), C.principalOrigin), Fund_Check: list(ta((t) => t.finance.fundCheck), C.fundCheck), Fund_Available_At_Check: aed(ta((t) => t.finance.fundAvailableAtCheck)),
  Recovery_Method: list(ta((t) => t.finance.recoveryMethod), C.recoveryMethod), Principal_Tax_Calculated: yn(ta((t) => t.finance.principalTaxCalculated)), Margin_Pct: num(ta((t) => t.finance.marginPct)),
  Posting_Set: ref("settlement", ta((t) => t.finance.postingSetId)), ERP_Status: text(ta((t) => t.finance.erpStatus)),
  // The R3/R4 flags exist once a claim or co-funding change ran the re-approval arm (written at ACT.FIN_RET).
  Reapproval_R3_Required: yn(ta((t) => (reapprovalRan(t) ? t.finance.reapprovalR3Required : undefined))), Reapproval_R4_Required: yn(ta((t) => (reapprovalRan(t) ? t.finance.reapprovalR4Required : undefined))),
  Principal_Acceptance_Required: yn(ta((t) => t.acceptance?.required)),
  Principal_Acceptance: list(ta((t) => t.acceptance?.outcome), PRINCIPAL_ACCEPTANCE), Dispute_Reason: list(ta((t) => t.acceptance?.disputeReason), C.disputeReason),
  Dispute_Route_To: list(ta((t) => t.acceptance?.disputeRouteTo), ACTIVITY_LIST_VALUES.disputeRouteTo), Requires_Extra_Approval: yn(ta((t) => (t.acceptance?.outcome === "disputed" ? t.acceptance.requiresExtraApproval : undefined))),
  Dispute_SLA_Days: num(ta((t) => t.acceptance?.disputeSlaDays)), Dispute_Approver: users(ta((t) => t.acceptance?.disputeApproverIds)), Dispute_Extra_Approver: users(ta((t) => t.acceptance?.disputeExtraApproverIds)),
  Dispute_Response: text(ta((t) => t.acceptance?.disputeResponse)),
  // The review (ACT.REVIEW): the activity's posted spend.
  Actual_Spend: derived(aed(ta((_t, r, c) => { const v = sum(c.all("settlements").filter((x: Rec) => x.postingSet?.activityId === r.id && x.postingSet.parkStatus === "posted").map((x: Rec) => x.postingSet.totalGross)); return v > 0 ? v : undefined; })))
};
/** A claim or co-funding change ran the re-approval arm (ACT.FIN_RET wrote the flags). */
function reapprovalRan(t: Rec): boolean {
  return t.finance.financeDecision.includes("claim_change") || t.finance.financeDecision.includes("cofunding_change");
}
const ACTIVITY_LINE_FIELDS: Record<string, Spec> = {
  Brand: ref("brand", tl((t) => t.brandId)), Sub_Category: ref("category", tl((t) => t.subCategoryId)), Line_Type: list(tl((t) => t.lineType), AL.lineType), Contribution_Amount: aed(tl((t) => t.contributionAmount)),
  Line_KPI: text(tl((t) => t.lineKpi)), Line_Description: text(tl((t) => t.description)), Tax_Class: text(tl((t) => t.taxClass)), Tax_Rate_Pct: num(tl((t) => t.taxRatePct)), Tax_Amount: aed(tl((t) => t.taxAmount)),
  Amount_Incl_Tax: aed(tl((t) => t.amountInclTax)),
  // Line Claim (Phase 3): the line's own claim, cumulative over the rounds (D54).
  Customer_Invoice_No: text(tl((t) => t.claim.customerInvoiceNo)), Contract_No: text(tl((t) => t.claim.contractNo)), Claim_Amount_Gross: aed(tl((t) => t.claim.claimAmountGross)),
  Claim_Base: aed(tl((t) => t.claim.claimBase)), Claim_Tax: aed(tl((t) => t.claim.claimTax)), Proof_Ref: text(tl((t) => t.claim.proofRef)),
  Proof_Status: list(tl((t) => t.claim.proofStatus), ACTIVITY_LIST_VALUES.proofStatus)
};
/** Every trade-activity field the map writes (the process list must name them, FLOWS.promotion.columns). */
export const TRADE_ACTIVITY_FIELD_IDS: readonly string[] = Object.keys(TRADE_ACTIVITY_FIELDS);

// ── the map: World collection → Kissflow rows ────────────────────────────────────────────────────────────────────
interface CollectionMap {
  flow: FlowKey;
  fields: Record<string, Spec>;
  /** One record → several rows (x is what the field getters see). */
  rows?: (r: Rec, c: View) => Rec[];
  /** The row's business key (hydrate's businessIdOf); default: the record id. */
  key?: (x: Rec, c: View) => string;
  filter?: (r: Rec, c: View) => boolean;
}

// ── Phase 5: agreements and rebates (PHASE45-FLOWS.md, D128, D129) ──────────────────────────────────────────────
const AGL = AGREEMENT_LIST_VALUES;
/** An agreement past a level's step holds that level's stamp (a send-back or a resubmit clears it). */
const AGR_PAST_L1 = new Set(["AGR.L2", "AGR.PRINCIPAL", "AGR.PRINCIPAL_RET", "AGR.ACTIVE", "AGR.EXPIRED", "AGR.CLOSED"]);
const AGR_PAST_L2 = new Set(["AGR.PRINCIPAL", "AGR.PRINCIPAL_RET", "AGR.ACTIVE", "AGR.EXPIRED", "AGR.CLOSED"]);
const lv = (r: Rec, level: number) => r.levels?.find((l: Rec) => l.level === level);

const MAP: Partial<Record<CollectionKey | "requestedEnvelopes" | "claimDocuments" | "claimPackLines" | "postingLines" | "agreementTerms" | "agreementAnnexures" | "rebatePostingSets" | "rebatePostingLines", CollectionMap>> = {
  principals: {
    flow: "principal",
    fields: {
      Principal_Name: text("name"), Principal_Code: text("id"), Market: text("market"), Trade_Contact_Name: text((r, c) => c.get("people", r.contactId)?.name),
      // The principal's own cadence once it has one (rebase §3.7, + Both); before that, its first envelope's (the seeding rule).
      Claim_Pack_Cadence: derived(list((r, c) => (r.claimPackCadence !== undefined ? (V.packCadence as Rec)[r.claimPackCadence] : (V.cadence as Rec)[c.all("supportEnvelopes").find((e: Rec) => e.principalId === r.id)?.reportingCadence]))),
      Reporting_Expectations: text("reportingExpectation"), Is_Active: constant(bool(() => 0), true),
      Origin_Country: text("originCountry"), Workspace_Access: bool("workspaceAccess"), Supplier_Account: text("supplierAccount"), Fund_Account: text("fundAccount"), Tax_Applicable: bool("taxApplicable"),
      Checkpoint: list("checkpoint", C.checkpoint)
    }
  },
  categories: {
    flow: "category",
    fields: {
      Category_Name: text("name"), Category_Code: text("id"), Parent_Category: text((r, c) => (r.parentId ? c.get("categories", r.parentId)?.name : undefined)),
      Sort_Order: num((r, c) => c.all("categories").findIndex((x: Rec) => x.id === r.id) + 1), Is_Active: constant(bool(() => 0), true)
    }
  },
  brands: {
    flow: "brand",
    fields: { Brand_Name: text("name"), Brand_Code: text("id"), Principal: ref("principal", "principalId"), Category: ref("category", "categoryId"), Is_Active: constant(bool(() => 0), true), Is_Delisted: bool("delisted"), Tax_Class: text("taxClass") }
  },
  skus: {
    flow: "sku", key: (r) => r.code,
    fields: {
      SKU_Name: text("name"), SKU_Code: text("code"), Barcode: text("barcode"), Brand: ref("brand", "brandId"), Category: ref("category", "categoryId"), UOM: list("uom", V.uom), Units_Per_Case: num("unitsPerCase"),
      Unit_Cost: aed("unitCost"), List_Price: aed("listPrice"), Is_Active: constant(bool(() => 0), true), Tax_Class_By_Country: text((r) => (r.taxClassByCountry ? JSON.stringify(r.taxClassByCountry) : undefined))
    }
  },
  retailPartners: {
    flow: "retailPartner",
    fields: {
      Retail_Partner_Name: text("name"), Partner_Code: text("id"), Banner_Format: list("format", V.channel), Account_Tier: list("tier", V.accountTier), Claim_Format: list("claimFormat", V.claimFormat),
      Claims_Contact_Name: text((r, c) => c.get("people", r.contactId)?.name), Store_Count: derived(num((r, c) => c.all("stores").filter((s: Rec) => s.partnerId === r.id).length)), Is_Active: constant(bool(() => 0), true), Retail_Group: text("group"),
      // Customer Account fields (rebase T1.1; the native Retail_Group column is hidden, the field is still written).
      Legal_Entity: ref("legalEntity", "legalEntityId"), Sales_Unit: ref("salesUnit", "salesUnitId"), Customer_Group: list("customerGroup", C.customerGroup), Outlet_Class: list("outletClass", C.outletClass),
      Chain_Code: text("chainCode"), Settlement_Account: text("settlementAccount"), Origin_Country: text("originCountry"), Engagement_Mode: list("engagement", C.engagement)
    }
  },
  people: {
    flow: "person",
    fields: {
      Person_Name: text("name"), Persona: list("role", V.persona), Job_Title: text("title"), Org_Type: list("orgKind", V.orgType),
      Organisation_Name: text((r, c) => (r.orgKind === "distributor" ? DISTRIBUTOR_NAME : r.orgKind === "principal" ? c.get("principals", r.orgId)?.name : c.get("retailPartners", r.orgId)?.name)),
      Principal: ref("principal", (r) => (r.orgKind === "principal" ? r.orgId : undefined)), Retail_Partner: ref("retailPartner", (r) => (r.orgKind === "retail" ? r.orgId : undefined)),
      Authority_Level: list((r) => (r.role === "approver" ? r.approverLevel : undefined), V.authorityLevel as Rec), Authority_Level_Code: num((r) => (r.role === "approver" ? r.approverLevel : undefined)), Is_Active: constant(bool(() => 0), true),
      Person_Status: list("status", C.personStatus), Contact_Role: list("contactRole", C.contactRole), Kissflow_User_Id: text("kissflowUserId")
    }
  },
  stores: {
    flow: "store",
    fields: {
      Store_Name: text("name"), Store_Code: text("id"), Retail_Partner: ref("retailPartner", "partnerId"), City: text("city"), Channel: list("channel", V.channel), Store_Tier: list("tier"), Latitude: num("lat"), Longitude: num("lng"),
      Is_Active: constant(bool(() => 0), true)
    }
  },
  mechanics: {
    flow: "mechanic",
    fields: {
      Mechanic_Name: text("name"), Mechanic_Code: text("id"), Claim_Calc_Rule: list((r) => r.claimRule.formula, V.calcRule), Claim_Calc_Description: text((r) => `${r.claimRule.description} (qty unit: ${r.claimRule.qtyUnit}; proof: ${r.claimRule.evidence})`),
      Tolerance_Pct: pct((r) => r.claimRule.tolerancePct), Requires_Photo_Evidence: bool((r) => r.claimRule.evidence === "photo"), Is_Active: constant(bool(() => 0), true), Short_Name: text("shortName")
    }
  },
  seasonalWindows: {
    flow: "seasonalWindow",
    fields: { Window_Name: text("name"), Window_Code: text("id"), Window_Start: date("start"), Window_End: date("end"), Window_Year: num((r) => Number(String(r.start).slice(0, 4))), Date_Source: constant(list(() => 0), "Manual"), Dates_Estimated: bool("approximate") }
  },
  authorityRules: {
    flow: "authorityMatrix",
    rows: (r) => {
      const mechs = r.mechanicIds.length ? r.mechanicIds : [null];
      const tiers = r.partnerTiers.length ? r.partnerTiers : [null];
      const out: Rec[] = [];
      for (const m of mechs) for (const t of tiers) out.push({ rule: r, mechanicId: m, tier: t, suffix: mechs.length * tiers.length > 1 ? ` [${[m, t].filter(Boolean).join(", ")}]` : "" });
      return out;
    },
    key: (x) => x.rule.id,
    fields: {
      Rule_Name: text((x) => `${x.rule.id} · ${x.rule.label}${x.suffix}`), Min_Amount: aed((x) => x.rule.minAmount), Max_Amount: aed((x) => x.rule.maxAmount), Mechanic: ref("mechanic", (x) => x.mechanicId),
      Account_Tier: list((x) => x.tier, V.accountTier), Required_Authority_Level: list((x) => x.rule.approverLevel, V.authorityLevel as Rec), Required_Authority_Level_Code: num((x) => x.rule.approverLevel),
      Authority_Step_Required: num((x) => (x.rule.steps.includes("authority") ? 1 : 0)), Rule_Order: num((x, c) => c.all("authorityRules").findIndex((y: Rec) => y.id === x.rule.id) + 1),
      Rule_Notes: text((x) => `Seed rule ${x.rule.id}: steps ${x.rule.steps.join(" + ")}; mechanics ${x.rule.mechanicIds.join(", ") || "any"}; tiers ${x.rule.partnerTiers.join(", ") || "any"}.`), Is_Active: constant(bool(() => 0), true)
    }
  },
  policies: {
    flow: "policy",
    rows: (r) => Object.entries(POLICY_KEYS).map(([k, meta]) => ({ policy: r, k, meta, value: r[k] })),
    key: (x) => `policy.${x.k}`,
    fields: {
      Policy_Name: text((x) => x.meta.name), Policy_Key: text((x) => `policy.${x.k}`), Policy_Scope: list((x) => x.meta.scope), Numeric_Value: num((x) => x.value), Value_Unit: text((x) => x.meta.unit),
      Is_Enabled: constant(bool(() => 0), true), Policy_Description: text((x) => `${x.meta.name}. Seed record ${x.policy.id}.`)
    }
  },
  agentPolicies: {
    flow: "policy",
    rows: (r) => Object.entries(r.values).map(([k, value]) => ({ ap: r, k, value })),
    key: (x) => `agent.${x.ap.agent}.${x.k}`,
    fields: {
      Policy_Name: text((x) => `${(V.agent as Rec)[x.ap.agent]}: ${x.k}`), Policy_Key: text((x) => `agent.${x.ap.agent}.${x.k}`), Policy_Scope: constant(list(() => 0), "Agents"), Agent: list((x) => x.ap.agent, V.agent),
      Numeric_Value: num((x) => x.value),
      Value_Unit: text((x) => (/Pct$|Share$|Confidence$|Coverage$/.test(x.k) ? "share (0-1)" : /Limit$/.test(x.k) ? "AED" : /Days/.test(x.k) ? "days" : /Hours$/.test(x.k) ? "hours" : "number")),
      Is_Enabled: bool((x) => x.ap.enabled), Honesty_Tag: list((x) => x.ap.agent, AGENT_TAG), Policy_Description: text((x) => `Agent console threshold. Seed record ${x.ap.id}.`)
    }
  },
  aiSettings: {
    flow: "aiSettings",
    rows: (r) =>
      [
        { k: "model", name: "Model", text: r.model },
        { k: "live_model", name: "Live (voice) model", text: r.liveModel },
        { k: "key_status", name: "Gemini key status", text: r.keyStatus },
        { k: "daily_call_cap", name: "Daily call cap", num: r.dailyCallCap },
        ...Object.entries(r.features).map(([f, on]) => ({ k: `feature.${f}`, name: `Feature: ${f}`, enabled: on }))
      ].map((x) => ({ ...x, s: r })),
    key: (x) => x.k,
    fields: { Setting_Name: text((x) => x.name), Setting_Key: text((x) => x.k), Setting_Value: text((x) => x.text), Numeric_Value: num((x) => x.num), Is_Enabled: bool((x) => x.enabled), Setting_Notes: text((x) => `Seed record ${x.s.id}.`) }
  },
  tradeBudgets: {
    flow: "tradeBudget",
    fields: {
      Budget_Title: text((r, c) => `${c.get("principals", r.principalId)?.name} ${r.fiscalYear} trade budget`), Principal: ref("principal", "principalId"), Fiscal_Year: text("fiscalYear"), Budget_Amount: aed("amount"),
      Enveloped_Amount: derived(aed((r, c) => sum(c.all("supportEnvelopes").filter((e: Rec) => e.tradeBudgetId === r.id).map((e: Rec) => e.cap)))), Budget_Notes: text((r) => `Seed record ${r.id}.`)
    }
  },
  supportEnvelopes: {
    flow: "supportEnvelope",
    fields: {
      Envelope_Title: text("name"), Envelope_Reference: text("id"), Principal: ref("principal", "principalId"), Trade_Budget: ref("tradeBudget", "tradeBudgetId"), Period_Start: date("periodStart"), Period_End: date("periodEnd"),
      Envelope_Status: list("status", V.envelopeStatus), Support_Rate_Pct: pct("supportRatePct"), Envelope_Cap: aed("cap"),
      // From the stage code (stagePredicates, D62): approved or completed; and waiting on funds review or a level.
      Approved_Commitments: derived(aed((r, c) => sum(c.all("promotions").filter((p: Rec) => p.envelopeId === r.id && hasApproval(p)).map((p: Rec) => p.plannedSpend)))),
      Pending_Commitments: derived(aed((r, c) => sum(c.all("promotions").filter((p: Rec) => p.envelopeId === r.id && pendingStep(p) !== null).map((p: Rec) => p.plannedSpend)))),
      Claimed_Amount: derived(aed((r, c) => c.d.envelope(r.id)?.claimed)), Settled_Amount: derived(aed((r, c) => c.d.envelope(r.id)?.settled)),
      Budget_Guard_State: derived(list((r, c) => c.d.envelope(r.id)?.tone, { normal: "OK", attention: "Warning", critical: "Hold" })),
      Categories_Covered: text((r, c) => r.categoryIds.map((id: string) => c.get("categories", id)?.name).join(", ")), Expected_Reporting: text((r) => (V.cadence as Rec)[r.reportingCadence]),
      Principal_Approved_On: date("approvedAt"), Approval_Request_Number: derived(text((r, c) => c.all("envelopeRequests").find((q: Rec) => q.kind === "new" && q.envelopeId === r.id)?.id)),
      Positions_Updated_At: derived(constant(dt(() => 0), "2026-09-24T09:00:00+04:00")), Brand_Codes: text((r) => r.brandIds.join(", "))
    }
  },
  requestedEnvelopes: {
    // GATE-13: the Requested envelope row of a New Envelope request with no envelope yet, under the id decideRequest gives it.
    flow: "supportEnvelope", filter: (r) => isRequestedNewEnvelope(r), key: (r) => requestedEnvelopeId(r),
    fields: {
      Envelope_Title: text("name"), Envelope_Reference: derived(text((r) => requestedEnvelopeId(r))), Principal: ref("principal", "principalId"), Trade_Budget: derived(ref("tradeBudget", (r, c) => requestedBudget(r, c)?.id)),
      Period_Start: date("periodStart"), Period_End: date("periodEnd"), Envelope_Status: constant(list(() => 0), "Requested"), Envelope_Cap: derived(aed("amount")), Approved_Commitments: constant(aed(() => 0), 0),
      Pending_Commitments: constant(aed(() => 0), 0),
      Categories_Covered: derived(text((r, c) => [...new Set(r.brandIds.map((id: string) => c.get("brands", id)?.categoryId))].map((id) => c.get("categories", id as string)?.name).join(", "))),
      Approval_Request_Number: text("id"), Positions_Updated_At: derived(constant(dt(() => 0), "2026-09-24T09:00:00+04:00")), Brand_Codes: text((r) => r.brandIds.join(", "))
    }
  },
  envelopeRequests: {
    flow: "envelopeRequest",
    fields: {
      Request_Title: text("name"), Request_Reference: text("id"), Brand_Codes: text((r) => r.brandIds.join(", ")), Request_Type: list("kind", V.requestType),
      Support_Envelope: ref("supportEnvelope", (r) => r.envelopeId ?? (isRequestedNewEnvelope(r) ? requestedEnvelopeId(r) : undefined)),
      Principal_Name: text((r, c) => c.get("principals", r.principalId)?.name), Requested_Amount: aed("amount"),
      // The envelope's cap as it stands: derived from another record (the map writes it at the Request step only).
      Current_Cap: derived(aed((r, c) => (r.kind === "top_up" ? c.get("supportEnvelopes", r.envelopeId)?.cap : undefined))),
      Proposed_Cap: derived(aed((r, c) => (r.kind === "top_up" ? (c.get("supportEnvelopes", r.envelopeId)?.cap ?? 0) + r.amount : r.amount))),
      Requested_Period_Start: date("periodStart"), Requested_Period_End: date("periodEnd"), Justification: text("objective"), Principal_Decision_Note: text("note"), Principal_Decided_On: date("decidedAt"),
      Approved_Amount: derived(aed((r) => (r.status === "approved" ? r.amount : undefined)))
    }
  },
  promotions: {
    flow: "promotion",
    fields: {
      Promotion_Title: text((r) => (isRetiredDraft(r) ? `[RETIRED] ${r.name}` : r.name)), Promotion_Reference: text("id"), Principal: ref("principal", "principalId"), Retail_Partner: ref("retailPartner", "partnerId"), Support_Envelope: ref("supportEnvelope", "envelopeId"),
      Primary_Category: derived(ref("category", (r, c) => c.get("brands", r.brandId)?.categoryId)), Primary_Brand: ref("brand", "brandId"), Seasonal_Window: ref("seasonalWindow", "seasonalWindowId"),
      Promotion_Owner: ref("person", "ownerId"), Objective: text("objective"), Success_Metric: text("successMetric"), Start_Date: date("start"), End_Date: date("end"),
      Origin: list((r) => (r.tradeActivity?.activityOrigin === "bulk_import" || r.tradeActivity?.activityOrigin === "retroactive" ? AL.origin[r.tradeActivity.activityOrigin as "bulk_import"] : V.origin[r.origin as "manual"])),
      Source_Promotion_Number: text((r, c) => (r.sourceRecommendationId ? c.get("nextCycleRecommendations", r.sourceRecommendationId)?.sourcePromotionId : undefined)),
      Source_Promotion_Id: kfid("promotion", (r, c) => (r.sourceRecommendationId ? c.get("nextCycleRecommendations", r.sourceRecommendationId)?.sourcePromotionId : undefined)),
      Planned_Spend: aed("plannedSpend"), Store_Count: num((r) => r.storeIds.length), Store_Codes: text((r) => r.storeIds.join(", ")),
      On_Hold: bool((r) => (r.hold ? true : undefined)), Held_By: text((r, c) => (r.hold ? actorName(r.hold.by, c) : undefined)), Held_At: dt((r) => r.hold?.at),
      // The Budget Guardian's hold on a plan in progress, or (from approval on) the customer's hold, which Activity_Status names.
      Hold_Reason: text((r) => r.hold?.reason ?? (r.tradeActivity?.activityStatus === "on_hold_by_customer" ? r.tradeActivity.holdReason : undefined)),
      Line_Count: derived(num((r, c) => c.all("promotionLines").filter((l: Rec) => l.promotionId === r.id).length)),
      Principal_Agreed_On: date("proposalAgreedAt"), Retail_Partner_Agreed_On: date("proposalAgreedAt"), Agreed_Slots: text("partnerCommitment"),
      Authority_Required: derived(num((r, c) => (reached(r, "build") ? c.d.authority(r)?.authorityRequired : undefined))),
      Required_Authority_Level: derived(num((r, c) => (reached(r, "build") ? c.d.authority(r)?.requiredLevel : undefined))),
      Required_Authority_Label: derived(list((r, c) => (reached(r, "build") ? c.d.authority(r)?.requiredLevel : undefined), V.authorityLevel as Rec)),
      Requested_Spend: aed("requestedSpend"),
      Funds_Decision_Note: text((r) => r.approvals.find((a: Rec) => a.step === "funds")?.note),
      Funds_Approved_On: date((r) => r.approvals.find((a: Rec) => a.step === "funds" && String(a.decision).startsWith("approved"))?.at),
      Authority_Decision_Note: text((r) => r.approvals.find((a: Rec) => a.step === "authority")?.note),
      Authority_Approved_On: date((r) => r.approvals.find((a: Rec) => a.step === "authority" && String(a.decision).startsWith("approved"))?.at),
      Terms_Language: list((r, c) => termsOf(r.id, c)?.language, V.language), Terms_Generated_At: dt((r, c) => termsOf(r.id, c)?.generatedAt), Terms_Published_On: date((r, c) => termsOf(r.id, c)?.sentAt),
      Terms_Accepted_On: date((r, c) => termsOf(r.id, c)?.acceptedAt), Accepted_By_Name: text((r, c) => { const t = termsOf(r.id, c); return t?.acceptedById ? c.get("people", t.acceptedById)?.name : undefined; }),
      Committed_Slots: text((r, c) => termsOf(r.id, c)?.slotsCommitted), ERP_Order_Reference: text((r, c) => termsOf(r.id, c)?.erpOrderRef),
      Readiness_Window_Closes_At: derived(dt((r, c) => c.all("storeReadiness").filter((x: Rec) => x.promotionId === r.id).map((x: Rec) => x.confirmBy).sort().at(-1))),
      Stores_Confirmed: derived(num((r, c) => { const rows = c.all("storeReadiness").filter((x: Rec) => x.promotionId === r.id); return rows.length ? rows.filter((x: Rec) => x.confirmedQty !== null).length : undefined; })),
      Stores_Short: derived(num((r, c) => { const rows = c.all("storeReadiness").filter((x: Rec) => x.promotionId === r.id); return rows.length ? rows.filter((x: Rec) => x.erpStockQty < x.plannedQty).length : undefined; })),
      Stores_Verified: derived(num((r, c) => (reached(r, "readiness") ? c.d.execution(r.id)?.verified : undefined))),
      Evidence_Coverage_Pct: derived(pct((r, c) => { const x = c.d.execution(r.id); return reached(r, "readiness") && x && x.total ? x.verified / x.total : undefined; })),
      Open_Issues: derived(num((r, c) => (reached(r, "readiness") ? c.d.execution(r.id)?.issues : undefined))),
      Claimed_Amount: derived(aed((r, c) => promoLineSums(r.id, c).claimed)), Settled_Amount: derived(aed((r, c) => promoLineSums(r.id, c).settled)),
      Recovered_Amount: derived(aed((r, c) => promoLineSums(r.id, c).recovered)), Written_Off_Amount: derived(aed((r, c) => promoLineSums(r.id, c).writtenOff)),
      Actual_Volume: derived(num((r, c) => (c.all("scorecards").some((s: Rec) => s.promotionId === r.id) ? c.d.uplift(r.id)?.actualUnits : undefined))),
      Baselined_Uplift_Pct: derived(pct((r, c) => (c.all("scorecards").some((s: Rec) => s.promotionId === r.id) ? c.d.uplift(r.id)?.upliftPct : undefined))),
      Trade_ROI: derived(num((r, c) => (c.all("scorecards").some((s: Rec) => s.promotionId === r.id) ? c.d.uplift(r.id)?.roi : undefined))),
      Reviewed_On: date((r, c) => c.all("scorecards").find((s: Rec) => s.promotionId === r.id && s.status === "final")?.finalisedAt ?? r.tradeActivity?.reviewClosedAt),
      Next_Cycle_Draft_Id: kfid("promotion", (r, c) => c.all("nextCycleRecommendations").find((n: Rec) => n.sourcePromotionId === r.id)?.createdPromotionId),
      ...TRADE_ACTIVITY_FIELDS
    }
  },
  promotionLines: {
    flow: "promotionLine",
    fields: {
      Line_Title: text((r, c) => `${r.id} · ${c.get("mechanics", r.mechanicId)?.shortName} · ${r.skuId ? c.get("skus", r.skuId)?.name : r.storeId ? c.get("stores", r.storeId)?.name : "partner-wide"}`),
      Line_Order: num((r) => Number(/-L(\d+)$/.exec(r.id)?.[1])), Promotion: ref("promotion", "promotionId"), SKU: ref("sku", "skuId"), Store: ref("store", "storeId"), Mechanic: ref("mechanic", "mechanicId"),
      Line_Status: derived(list((r, c) => ({ draft: "Draft", sent_back: "Draft", pending_funds: "Draft", pending_authority: "Draft", approved: "Active", closed: "Active", rejected: "Cancelled", withdrawn: "Cancelled" } as Rec)[c.get("promotions", r.promotionId)?.status])),
      Discount_Per_Unit: aed((r) => (r.mechanicId === "mech-price-off" || r.mechanicId === "mech-qps" ? r.unitRate : undefined)), Unit_Cost: aed((r) => (r.mechanicId === "mech-foc" ? r.unitRate : undefined)),
      Free_Units: num((r) => (r.mechanicId === "mech-foc" ? r.plannedQty : undefined)), Display_Fee: aed((r) => (["mech-display", "mech-flyer", "mech-sampling"].includes(r.mechanicId) ? r.unitRate : undefined)),
      Listing_Fee: aed((r) => (r.mechanicId === "mech-listing" ? r.unitRate : undefined)), Planned_Quantity: num("plannedQty"), Planned_Spend: aed("plannedSpend"), Line_Reason: text("note"), Unit_Rate: aed("unitRate"),
      Target_Quantity: num("targetQty"),
      ...ACTIVITY_LINE_FIELDS
    }
  },
  storeReadiness: {
    flow: "storeReadiness",
    fields: {
      Readiness_Title: text((r, c) => `${r.id} · ${c.get("stores", r.storeId)?.name}`), Promotion: ref("promotion", "promotionId"),
      Promotion_Line: derived(ref("promotionLine", (r, c) => { const ls = c.all("promotionLines").filter((l: Rec) => l.promotionId === r.promotionId && l.storeId === r.storeId); return ls.length === 1 ? ls[0].id : undefined; })),
      Store: ref("store", "storeId"), Readiness_Status: derived(list((r) => readinessStatus(r))), Planned_Quantity: num("plannedQty"), ERP_Stock_Quantity: num("erpStockQty"),
      Shortfall_Quantity: derived(num((r) => Math.max(0, r.plannedQty - r.erpStockQty))), Confirmed_Quantity: num("confirmedQty"), Received_Quantity: num("receivedQty"),
      Variance_Resolution: list((r) => (r.redispatchRequested ? "Re-dispatch" : r.receivedQty !== null ? "None" : undefined)), Confirmation_Deadline: dt("confirmBy"), Confirmed_At: dt("confirmedAt"), Stock_Checked_At: dt("checkedAt"),
      Received_At: dt("receivedAt")
    }
  },
  storeVisits: {
    flow: "storeVisit",
    fields: {
      Visit_Title: text((r, c) => `${r.id} · ${c.get("stores", r.storeId)?.name}`), Promotion: ref("promotion", "promotionId"), Store: ref("store", "storeId"), Merchandiser: ref("person", "merchandiserId"),
      Visit_Status: list("status", V.visitStatus), Planned_Date: date("scheduledFor"), Visited_At: dt("visitedAt"), Checklist_Total: num((r) => r.checklist.length), Checklist_Done: num((r) => r.checklist.filter((x: Rec) => x.done).length),
      Completion_Pct: derived(pct((r) => (r.checklist.length ? r.checklist.filter((x: Rec) => x.done).length / r.checklist.length : undefined))), Issue_Note: text("note"), Scheduled_For: dt("scheduledFor"),
      Checklist_JSON: text((r) => JSON.stringify(r.checklist)), Updates_JSON: text((r) => (r.updates?.length ? JSON.stringify(r.updates) : undefined)),
      Issue_Type: list((r) => lastIssue(r)?.check, V.issueType), Issue_Status: list((r) => (lastIssue(r) ? "Open" : undefined)), Issue_Owner: text((r) => lastIssue(r)?.owner), Fix_By: dt((r) => lastIssue(r)?.dueAt),
      Nudges_JSON: text((r) => (r.nudges?.length ? JSON.stringify(r.nudges) : undefined)), Nudge_Count: num((r) => (r.nudges?.length ? r.nudges.length : undefined)), Last_Nudged_At: dt((r) => r.nudges?.at(-1)?.at)
    }
  },
  evidence: {
    flow: "evidence",
    fields: {
      Evidence_Title: text((r, c) => `${r.id} · ${c.get("stores", r.storeId)?.name}`), Store_Visit: ref("storeVisit", "visitId"), Promotion: ref("promotion", "promotionId"), Store: ref("store", "storeId"),
      Evidence_Source: list((r) => r.capturedBy.kind, V.evidenceSource), Captured_By_Name: text((r, c) => c.get("people", r.capturedBy.personId)?.name), Captured_At: dt("capturedAt"), Latitude: num("lat"), Longitude: num("lng"),
      Geofence_Check: list("geofence", V.geofence), Display_Check: list((r) => r.verdicts.find((v: Rec) => v.check === "display")?.state, V.check), Price_Check: list((r) => r.verdicts.find((v: Rec) => v.check === "price")?.state, V.check),
      SKUs_Visible: num((r) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(r.verdicts.find((v: Rec) => v.check === "skus")?.label ?? ""); return m ? Number(m[1]) : undefined; }),
      SKUs_Expected: num((r) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(r.verdicts.find((v: Rec) => v.check === "skus")?.label ?? ""); return m ? Number(m[2]) : undefined; }),
      AI_Confidence: num("aiConfidence"), AI_Note: text((r) => r.verdicts.map((v: Rec) => `${v.check}: ${v.label}`).join("; ")), Evidence_Verdict: derived(list((r) => evidenceVerdict(r))),
      Override_Verdict: list((r) => r.override?.state, V.overrideVerdict), Override_Reason: text((r) => r.override?.note), Override_By_Name: text((r, c) => (r.override ? c.get("people", r.override.byId)?.name : undefined)),
      Check_Source: list((r) => (r.source === "pending" ? undefined : r.source), V.checkSource), Illustration_JSON: text((r) => (r.photo ? JSON.stringify(r.photo) : undefined))
    }
  },
  sellOut: {
    flow: "sellOut",
    fields: {
      Sell_Out_Title: text("id"), Retail_Partner: ref("retailPartner", "partnerId"), SKU: ref("sku", "skuId"), Week_Start: date("weekStart"), Units_Sold: num("units"),
      Data_Source: constant(list(() => 0), "Retailer EPOS (simulated)"), Is_Simulated: constant(bool(() => 0), true)
    }
  },
  erpInvoices: {
    flow: "erpInvoice",
    rows: (inv) => inv.lines.map((l: Rec, i: number) => ({ inv, l, i })),
    key: (x) => x.inv.id,
    fields: {
      Invoice_Number: text((x) => x.inv.id), Invoice_Date: date((x) => x.inv.invoiceDate), Invoice_Type: constant(list(() => 0), "Sell-in Invoice"), Retail_Partner: ref("retailPartner", (x) => x.inv.partnerId),
      SKU: ref("sku", (x) => x.l.skuId), Quantity: num((x) => x.l.qty), Unit_Price: aed((x) => x.l.unitPrice), Data_Source: constant(list(() => 0), "Distributor ERP (simulated)"), Is_Simulated: constant(bool(() => 0), true)
    }
  },
  changeRequests: {
    flow: "changeRequest",
    fields: {
      Change_Title: text((r, c) => `${r.id} · ${CHANGE_LABELS.changeType[r.changeType as "cancel"]} ${c.get("promotions", r.targetActivityId)?.name ?? r.targetActivityId}`), Change_Reference: text("id"),
      Change_Type: list("changeType", CHANGE_LIST_VALUES.changeType), Target_Activity: ref("promotion", "targetActivityId"), Requester_Person: text("requesterId"),
      Requester_Name: text((r, c) => c.get("people", r.requesterId)?.name), Requested_At: dt((r) => r.submittedAt ?? r.createdAt), Apply_Mode: list("applyMode", CHANGE_LIST_VALUES.applyMode),
      Eligibility_Result: text("eligibilityResult"), Reason_To_Revise: text("reasonToRevise"), New_Start: date("newStart"), New_End: date("newEnd"), New_Sub_Type: ref("activityType", "newSubTypeId"),
      // JSON text (PHASE45-FLOWS.md): the activity line, quantity, rate (the per-unit discount) or amount; never a line added or removed.
      Line_Changes: text((r) => (r.lineChanges.length > 0 ? JSON.stringify(r.lineChanges.map((l: Rec) => ({ line: l.lineId, quantity: l.plannedQty, rate: l.unitRate, amount: l.amount }))) : undefined)),
      Cancel_Reason: text("reason")
    }
  },
  agreementElements: {
    flow: "agreementElement",
    fields: {
      Element_Name: text("name"), Element_Code: text("code"), Family: list("family", AGL.family), Is_Sales_Based: yn((r) => r.isSalesBased), Slab_Allowed: yn((r) => r.slabAllowed),
      Default_Frequency: list("defaultFrequency", AGL.frequency), Config_Status: list("status", C.configStatus)
    }
  },
  agreements: {
    flow: "agreement",
    fields: {
      Agreement_Title: text("title"), Agreement_Reference: text("id"), Agreement_Kind: list("kind", AGL.kind), Legal_Entity: ref("legalEntity", "legalEntityId"), Principal: ref("principal", "principalId"),
      Account_Level: list("accountLevel", AGL.accountLevel), Customer_Account: ref("retailPartner", "customerAccountId"), Settlement_Account: text("settlementAccount"),
      Sales_Units: text((r, c) => (r.salesUnitIds.length > 0 ? r.salesUnitIds.map((u: string) => c.get("salesUnits", u)?.code ?? u).join(", ") : undefined)), Routing_Sales_Unit: ref("salesUnit", "routingSalesUnitId"),
      Brand: ref("brand", "brandId"), Category: ref("category", "categoryId"), Start_Date: date("start"), End_Date: date("end"), Rebate_Base: list("rebateBase", AGL.rebateBase), VAT_Basis: list("vatBasis", AGL.vatBasis),
      Combo_Key: text("comboKey"), Supersedes: text("supersedes"),
      // Routing at submit (Draft or Returned by principal): the level approvers and whether the principal step runs.
      Level_1_Approver: users((r) => (r.submittedAt ? lv(r, 1)?.approverIds : undefined)), Level_2_Approver: users((r) => (r.submittedAt ? lv(r, 2)?.approverIds : undefined)),
      Principal_Approval_Required: yn((r) => (r.submittedAt ? r.principalApprovalRequired : undefined)),
      // A level's stamp is written at its own step; clearing it after a send-back or a resubmit waits for that step (the reader
      // reads a stamp only on an agreement past the level).
      Level_1_Approved_By: derived(users((r) => (AGR_PAST_L1.has(r.stageCode) ? lv(r, 1)?.approvedById : undefined), true)), Level_1_Approved_On: derived(date((r) => (AGR_PAST_L1.has(r.stageCode) ? lv(r, 1)?.approvedAt : undefined))),
      Level_2_Approved_By: derived(users((r) => (AGR_PAST_L2.has(r.stageCode) ? lv(r, 2)?.approvedById : undefined), true)), Level_2_Approved_On: derived(date((r) => (AGR_PAST_L2.has(r.stageCode) ? lv(r, 2)?.approvedAt : undefined))),
      Send_Back_Count: num((r) => (r.sendBackCount > 0 ? r.sendBackCount : undefined)),
      Principal_Decision: list((r) => r.principalDecision?.outcome, PRINCIPAL_DECISION), Principal_Decision_Reason: text((r) => r.principalDecision?.reason),
      Terminated: yesOnly((r) => r.terminated), Terminate_Date: date("terminateDate"), Superseded: yesOnly((r) => r.superseded), Superseded_By: text("supersededBy"),
      Agreement_Document_Ref: text("documentRef"), Remarks: text("remarks")
    }
  },
  // PG Agreement Term and Annexure rows, from the agreement (one record → its rows).
  agreementTerms: {
    flow: "agreementTerm",
    rows: (a) => a.terms.map((t: Rec) => ({ a, t })),
    key: (x) => x.t.id,
    fields: {
      Term_Title: text((x) => `${x.t.id} · ${x.t.title}`), Agreement: ref("agreement", (x) => x.a.id), Term_Order: num((x) => x.t.order), Element: ref("agreementElement", (x) => x.t.elementId),
      Element_Family: list((x) => x.t.elementFamily, AGL.family), Is_Sales_Based: yn((x) => x.t.isSalesBased), Calc_Type: list((x) => x.t.calcType, AGL.calcType), Slab_From: num((x) => x.t.slabFrom),
      Slab_To: num((x) => x.t.slabTo), Rate_Pct: num((x) => x.t.ratePct), Fixed_Annual_Amount: aed((x) => x.t.fixedAnnualAmount), Funded_By: list((x) => x.t.fundedBy, AGL.fundedBy),
      Shared_Principal_Pct: num((x) => x.t.sharedPrincipalPct), Frequency: list((x) => x.t.frequency, AGL.frequency), Next_Accrual_Date: date((x) => x.t.nextAccrualDate),
      Customer_Scope_Note: text((x) => x.t.customerScopeNote), Remarks: text((x) => x.t.remarks)
    }
  },
  agreementAnnexures: {
    flow: "agreementAnnexure",
    rows: (a) => a.annexure.map((x: Rec) => ({ a, x })),
    key: (r) => r.x.id,
    fields: {
      Annexure_Title: text((r) => `${r.x.id} · ${r.x.title}`), Agreement: ref("agreement", (r) => r.a.id), Term: ref("agreementTerm", (r) => r.x.termId), Element: ref("agreementElement", (r) => r.x.elementId),
      Guidelines: text((r) => r.x.guidelines), Fixture_Dimension: text((r) => r.x.fixtureDimension), Number_Of_Displays: num((r) => r.x.numberOfDisplays), Number_Of_Flyers: num((r) => r.x.numberOfFlyers),
      Duration: text((r) => r.x.duration), Region_Branch: text((r) => r.x.regionBranch), Supplementary_Remarks: text((r) => r.x.supplementaryRemarks)
    }
  },
  rebateAccruals: {
    flow: "rebateAccrual",
    fields: {
      Accrual_Title: text((r, c) => `${r.id} · ${c.get("agreements", r.agreementId)?.terms.find((t: Rec) => t.id === r.termId)?.title ?? r.termId} ${r.periodKey}`), Accrual_Key: text("accrualKey"),
      Agreement: ref("agreement", "agreementId"), Term: ref("agreementTerm", "termId"), Period_Key: text("periodKey"), Period_Start: date("periodStart"), Period_End: date("periodEnd"), Basis: list("basis", AGL.basis),
      Sales_Amount: aed("salesAmount"), Rate_Pct: num("ratePct"), Amount_Gross: aed("amountGross"), Amount_Base: aed("amountBase"), Amount_Tax: aed("amountTax"), Funded_By: list("fundedBy", AGL.fundedBy),
      Cofunding_Pct: num("cofundingPct"), Accrual_Status: list("status", AGL.accrualStatus), Settlement: ref("rebateSettlement", "settlementId"), Accrued_At: dt("accruedAt")
    }
  },
  rebateSettlements: {
    flow: "rebateSettlement",
    fields: {
      Settlement_Title: text((r, c) => `${r.id} · ${c.get("agreements", r.agreementId)?.title ?? r.agreementId} ${r.periodKey}`), Settlement_Reference: text("id"), Agreement: ref("agreement", "agreementId"),
      Principal: ref("principal", "principalId"), Customer_Account: ref("retailPartner", "customerAccountId"), Legal_Entity: ref("legalEntity", "legalEntityId"), Period_Key: text("periodKey"),
      Period_Start: date("periodStart"), Period_End: date("periodEnd"), Settlement_Key: text("settlementKey"), Accrual_Count: num((r) => r.accrualIds.length), Total_Gross: aed("totalGross"),
      Total_Base: aed("totalBase"), Total_Tax: aed("totalTax"), Principal_Share: aed("principalShare"), Distributor_Share: aed("distributorShare"), Finance_Comments: text("financeComments"),
      Reviewed_By_Person: text("reviewedById"), Reviewed_At: dt("reviewedAt"), Posting_Set: ref("settlement", (r) => r.postingSets.at(-1)?.id), ERP_Doc_Numbers: text("erpDocNumbers"), Posted_At: dt("postedAt"),
      Remarks: text("remarks")
    }
  },
  // The settlement's posting sets: PG Posting Set rows with Source Rebate settlement and no activity, and their lines (D129).
  rebatePostingSets: {
    flow: "settlement",
    rows: (r) => r.postingSets.map((p: Rec) => ({ r, p })),
    key: (x) => x.p.id,
    fields: {
      Settlement_Title: text((x) => `${x.p.id} · ${x.r.id}`), Settlement_Amount: aed((x) => x.p.totalGross), Settlement_Route: constant(list(() => 0), "Posting approval"),
      Source: list((x) => x.p.source, POSTING_LABELS.source), Round: num((x) => x.p.round), Attempt: num((x) => x.p.attempt), Legal_Entity: ref("legalEntity", (x) => x.p.legalEntityId), Currency: text((x) => x.p.currency),
      Total_Gross: aed((x) => x.p.totalGross), Total_Base: aed((x) => x.p.totalBase), Total_Tax: aed((x) => x.p.totalTax), Recovery_Method: list((x) => x.p.recoveryMethod, C.recoveryMethod),
      Fund_Check: list((x) => x.p.fundCheck, C.fundCheck), Park_Status: list((x) => x.p.parkStatus, POSTING_LABELS.parkStatus), Parked_At: dt((x) => x.p.parkedAt), ERP_Doc_Numbers: text((x) => x.p.erpDocNumbers),
      Idempotency_Key: text((x) => x.p.idempotencyKey), Posted_At: dt((x) => x.p.postedAt), Reversal_Reason: text((x) => x.p.reversalReason), Reversed_At: dt((x) => x.p.reversedAt),
      Posted_By_Person: text((x) => x.p.postedById), ERP_Posting_Reference: text((x) => (x.p.parkStatus === "posted" ? x.p.erpDocNumbers : undefined))
    }
  },
  rebatePostingLines: {
    flow: "postingLine",
    rows: (r) => r.postingSets.flatMap((p: Rec) => p.lines.map((l: Rec, i: number) => ({ p, l, i }))),
    key: (x) => x.l.id,
    fields: {
      Posting_Line_Title: text((x) => `${x.l.id} · ${(POSTING_LABELS.document as Rec)[x.l.document]}`), Posting_Set: ref("settlement", (x) => x.p.id), Line_Order: num((x) => x.i + 1),
      Document: list((x) => x.l.document, POSTING_LABELS.document), Doc_Type: text((x) => x.l.docType), Posting_Key: text((x) => x.l.postingKey), Tax_Code: text((x) => x.l.taxCode),
      Tax_Calculated: list((x) => (x.l.taxCalculated ? "Yes" : "No")), Account: text((x) => x.l.account), Amount_Base: aed((x) => x.l.amountBase), Tax_Amount: aed((x) => x.l.taxAmount), Amount_Gross: aed((x) => x.l.amountGross),
      ERP_Doc_No: text((x) => x.l.erpDocNo), Posting_Status: list((x) => x.l.status, POSTING_LABELS.parkStatus)
    }
  },
  claims: {
    flow: "claim",
    fields: {
      Claim_Title: text((r, c) => `${c.get("retailPartners", r.partnerId)?.name} ${r.id}`), Claim_Reference: text("id"),
      // A deduction names the activity its link points at: the M2 request, the applied link, else the proposal (D80: a fresh read restores them).
      Promotion: ref("promotion", (r) => (r.deduction ? (r.deduction.pendingLink?.activityId ?? r.deduction.linkedActivityIds[0] ?? r.deduction.proposedActivityId ?? r.promotionId) : r.promotionId)), Retail_Partner: ref("retailPartner", "partnerId"),
      Retailer_Document_Number: text("id"), Claim_Format: list("format", V.claimFormat), Claim_Language: list("language", V.language), Claim_Date: date("receivedAt"),
      Claim_Period_From: derived(date((r, c) => c.all("claimLines").filter((l: Rec) => l.claimId === r.id).map((l: Rec) => l.periodStart).sort()[0])),
      Claim_Period_To: derived(date((r, c) => c.all("claimLines").filter((l: Rec) => l.claimId === r.id).map((l: Rec) => l.periodEnd).sort().at(-1))),
      // Planned_Spend mirrors the linked activity, which a deduction gains at matching: it waits for a step that takes it.
      Claimed_Total: aed("documentTotal"), Planned_Spend: derived(aed((r, c) => (r.promotionId ? c.get("promotions", r.promotionId)?.plannedSpend : undefined))),
      Line_Count: derived(num((r, c) => c.all("claimLines").filter((l: Rec) => l.claimId === r.id).length)), Intake_Confidence: num("intakeConfidence"), Intake_By: list("intakeSource", V.intakeBy),
      Accepted_Amount: derived(aed((r, c) => claimSums(r.id, c).accepted)), Disputed_Amount: derived(aed((r, c) => claimSums(r.id, c).disputed)),
      Evidence_Blocked_Amount: derived(aed((r, c) => sum(c.all("claimLines").filter((l: Rec) => l.claimId === r.id).map((l: Rec) => c.d.match(l.id)?.gate.heldAmount)))),
      // A deduction's Duplicate_Amount is its own (written at matching, before the Close condition reads it).
      Duplicate_Amount: derived(aed((r, c) => (r.deduction ? r.deduction.duplicateAmount : sum(c.all("claimLines").filter((l: Rec) => l.claimId === r.id && c.d.match(l.id)?.duplicateOfLineId).map((l: Rec) => l.claimedAmount))))),
      Write_off_Amount: derived(aed((r, c) => claimSums(r.id, c).writtenOff)),
      Settled_Amount: derived(aed((r, c) => sum(c.all("settlements").filter((s: Rec) => s.claimId === r.id && settlesMoney(s)).map((s: Rec) => s.amount)))),
      Recovered_Amount: derived(aed((r, c) => claimSums(r.id, c).recovered)), Written_Off_Amount: derived(aed((r, c) => claimSums(r.id, c).writtenOff)),
      Settlement_Completed_On: derived(date((r, c) => (r.status === "closed" ? c.all("settlements").filter((s: Rec) => s.claimId === r.id).map((s: Rec) => s.approvedAt).sort().at(-1) : undefined))),
      // PG Deduction (rebase T3.1 fields, PHASE3-FLOWS.md): Statement (at Intake), Matching, Close. The document links to the
      // deduction through its own Claim reference; Claim_Document is left blank (both are created in one write).
      Intake_Channel: list(dd((d) => d.channel), DEDUCTION_LIST_VALUES.channel), Settlement_Account: text(dd((d) => d.settlementAccount)), Statement_Reference: text(dd((d) => d.statementReference)),
      Statement_Amount: aed(dd((d) => d.statementAmount)), Statement_Date: date(dd((d) => d.statementDate)), Deduction_Description: text(dd((d) => d.description)), Principal: ref("principal", dd((_d, r) => r.principalId)),
      Supporting_Document_Ref: text(dd((d) => d.supportingDocumentRef)), Pre_Rebase: yesOnly(dd((d) => d.preRebase)),
      Matched_Amount: aed(dd((d) => (d.stageCode === "DED.INTAKE" ? undefined : d.matchedAmount))), Unmatched_Amount: aed(dd((d) => (d.stageCode === "DED.INTAKE" ? undefined : Math.round((d.unmatchedAmount - (d.claimedAmount ?? 0)) * 100) / 100))),
      Classification: list(dd((d) => d.classification), DEDUCTION_LIST_VALUES.classification), Link_Status: list(dd((d) => d.linkStatus ?? (d.linkedActivityIds.length > 0 ? "applied" : d.proposedActivityId ? "proposed" : undefined)), LINK_STATUS), Linked_At: dt(dd((d) => d.linkedAt ?? d.pendingLink?.requestedAt)),
      Linked_By_Name: text(dd((d, _r, c) => (d.linkedById ? c.get("people", d.linkedById)?.name : undefined))),
      Match_Note: text((r) => (r.status === "void" ? `${VOID_MARK} Voided: the claim intake was undone.` : r.deduction?.matchNote)),
      Close_Outcome: multi(dd((d) => (d.closeOutcome ? [d.closeOutcome] : undefined)), DEDUCTION_LIST_VALUES.closeOutcome), Close_Note: text(dd((d) => d.closeNote)), Closed_At: dt(dd((d) => d.closedAt)),
      // Phase 4 (D122, D131): the route to the sales unit claim (written at Matching), the claim (at the claim step) and the
      // write-off approval. The claim's activity is the Promotion above; the claimer and their words are the deduction.claimed row.
      Suspected_Sales_Units: text(dd((d, _r, c) => (d.suspectedSalesUnitIds.length > 0 ? d.suspectedSalesUnitIds.map((u: string) => c.get("salesUnits", u)?.code ?? u).join(", ") : undefined))),
      Claim_Route: list(dd((d) => d.claimRoute ?? undefined)), Claimers: users(dd((d) => (d.claimRoute && d.claimerIds.length > 0 ? d.claimerIds : undefined))),
      Claimed_Amount: aed(dd((d) => (d.claimedAmount > 0 ? d.claimedAmount : undefined))),
      Write_off_Decision_Note: text(dd((d) => d.writeOffDecisionNote)), Write_off_Approved_On: date(dd((d) => d.writeOffApprovedAt))
    }
  },
  claimDocuments: {
    flow: "claimDocument",
    fields: {
      Document_Title: text((r) => r.deduction?.claimDocument.documentName ?? r.sourceDocumentName), Retailer_Document_Number: text("id"), Retail_Partner: ref("retailPartner", "partnerId"), Claim: ref("claim", "id"),
      Document_Format: list("format", V.claimFormat), Document_Language: list("language", V.language),
      // A deduction's document channel (PG Intake Channel: Statement and Portal claim appended; the simulated channels keep "(simulated)", D72).
      Intake_Channel: list((r) => (r.deduction ? DEDUCTION_LIST_VALUES.documentChannel[r.deduction.channel as "statement"] : (V.intakeChannel as Rec)[r.channel])), Received_At: dt((r) => r.deduction?.claimDocument.receivedAt ?? r.receivedAt), Document_Status: derived(list((r) => (r.status === "void" ? "Void" : "Linked"))),
      Extraction_Source: list("intakeSource", V.extractionSource), Extraction_Confidence: num("intakeConfidence"), Extracted_Total: aed("documentTotal"),
      Extracted_Line_Count: derived(num((r, c) => c.all("claimLines").filter((l: Rec) => l.claimId === r.id).length)), Extracted_Promotion_Reference: text("promotionId")
    }
  },
  claimLines: {
    flow: "claimLine",
    fields: {
      Claim_Line_Title: text((r) => `${r.id} · ${r.description}`), Line_Order: num("lineNo"), Claim: ref("claim", "claimId"),
      Promotion_Line: ref("promotionLine", (r) => (r.promotionLineIds.length === 1 ? r.promotionLineIds[0] : undefined)), SKU: ref("sku", "skuId"), Store: ref("store", (r) => (r.storeIds.length === 1 ? r.storeIds[0] : undefined)),
      Claimed_Description: text("description"), Claimed_Mechanic: text((r, c) => c.get("mechanics", r.mechanicId)?.name), Claimed_Quantity: num("claimedQty"), Claimed_Amount: aed("claimedAmount"),
      Expected_Amount: derived(aed((r, c) => c.d.match(r.id)?.calc.expectedAmount)), Match_Confidence: derived(num((r, c) => c.d.match(r.id)?.confidence)),
      Plan_Check: derived(list((r, c) => c.d.match(r.id)?.checks.plan, V.check)), Evidence_Check: derived(list((r, c) => c.d.match(r.id)?.checks.evidence, V.check)), ERP_Check: derived(list((r, c) => c.d.match(r.id)?.checks.erp, V.check)),
      Evidence_Stores_Verified: derived(num((r, c) => c.d.match(r.id)?.gate.verifiedStoreIds.length)), Evidence_Stores_Required: derived(num((r, c) => c.d.match(r.id)?.gate.requiredStoreIds.length)),
      Evidence_Blocked_Amount: derived(aed((r, c) => c.d.match(r.id)?.gate.heldAmount)), Duplicate_Flag: derived(bool((r, c) => Boolean(c.d.match(r.id)?.duplicateOfLineId))),
      Duplicate_Of_Reference: text((r, c) => c.d.match(r.id)?.duplicateOfLineId), Claim_Line_Status: derived(list((r, c) => claimLineStatus(r, c))),
      Accepted_Amount: aed("acceptedAmount"), Disputed_Amount: aed("disputedAmount"), Recovered_Amount: aed("recoveredAmount"), Written_Off_Amount: aed("writtenOffAmount"),
      Decided_By: list((r, c) => r.match?.decidedBy?.kind ?? (c.all("matchResults").find((m: Rec) => m.claimLineId === r.id)?.agentDecision === "straight_through" ? "agent" : undefined), V.actorType),
      Decided_By_Name: text((r, c) => (r.match?.decidedBy ? actorName(r.match.decidedBy, c) : undefined)), Decided_At: dt((r) => r.match?.decidedAt),
      // The settlement that settles the line: a live one first (a set reversed before posting settles nothing, D67).
      Settlement: ref("settlement", (r, c) => { const all = c.all("settlements").filter((s: Rec) => s.allocations.some((a: Rec) => a.lineId === r.id)); return (all.find((s: Rec) => s.status !== "reversed" && s.postingSet?.parkStatus !== "reversed") ?? all[0])?.id; }),
      Retailer_Line_Reference: text("retailerRef"),
      Match_Status: list((r) => r.match?.matchStatus, DEDUCTION_LIST_VALUES.matchStatus), Match_Reason: text((r) => r.match?.matchReason), Duplicate_Of_Line: text((r) => r.match?.duplicateOfLineId),
      Brand: ref("brand", (r) => r.match?.brandId),
      Promotion_Line_Refs: text((r) => r.promotionLineIds.join(", ")), Store_Codes: text((r) => r.storeIds.join(", ")), Period_From: date("periodStart"), Period_To: date("periodEnd")
    }
  },
  matchResults: {
    flow: "matchResult",
    fields: {
      Match_Title: text("id"), Claim_Line: ref("claimLine", "claimLineId"), Match_Attempt: constant(num(() => 0), 1), Matched_At: dt("matchedAt"), Matched_By: list((r) => (r.agentRunId ? "agent" : "human"), V.actorType),
      Matching_Agent: list((r, c) => (r.agentRunId ? c.get("agentRuns", r.agentRunId)?.agent : undefined), V.agent), Plan_Check: derived(list((r, c) => c.d.match(r.claimLineId)?.checks.plan, V.check)),
      Evidence_Check: derived(list((r, c) => c.d.match(r.claimLineId)?.checks.evidence, V.check)), ERP_Check: derived(list((r, c) => c.d.match(r.claimLineId)?.checks.erp, V.check)),
      Claimed_Amount: aed((r, c) => c.get("claimLines", r.claimLineId)?.claimedAmount), Expected_Amount: derived(aed((r, c) => c.d.match(r.claimLineId)?.calc.expectedAmount)),
      Tolerance_Pct_Applied: pct((r, c) => c.get("mechanics", c.get("claimLines", r.claimLineId)?.mechanicId)?.claimRule.tolerancePct), Confidence_Score: derived(num((r, c) => c.d.match(r.claimLineId)?.confidence)),
      Match_Outcome: derived(list((r, c) => matchOutcome(r.claimLineId, c))),
      Rules_Trace: derived(text((r, c) => { const m = c.d.match(r.claimLineId); return m ? [m.calc.working, ...m.reasons].filter(Boolean).join("\n") : undefined; })),
      Explanation: text((r, c) => (r.explanationId ? c.get("aiOutputs", r.explanationId)?.text : undefined)), Is_Current: constant(bool(() => 0), true),
      AI_Model: text((r, c) => (r.explanationId ? c.get("aiOutputs", r.explanationId)?.model : undefined)), AI_Generated_At: dt((r, c) => (r.explanationId ? c.get("aiOutputs", r.explanationId)?.generatedAt : undefined))
    }
  },
  settlements: {
    flow: "settlement",
    fields: {
      Settlement_Title: text((r) => `${r.id} · ${r.claimId ?? r.postingSet?.activityId ?? ""}`), Credit_Note_Reference: text("creditNoteId"), Claim: ref("claim", "claimId"), Settlement_Amount: aed("amount"), Settled_Line_Count: num((r) => r.allocations.length),
      // A posting round (D54) is approved at posting approval; a legacy settlement by the Settler or an analyst.
      Settlement_Route: list((r) => (r.postingSet !== undefined && !r.postingSet.preRebase ? "Posting approval" : r.approvedBy.kind === "agent" ? "Straight-Through" : "Analyst Approved")), Settled_By: list((r) => r.approvedBy.kind, V.actorType), Settled_By_Name: text((r, c) => actorName(r.approvedBy, c)),
      // The legacy projection (D74): a set the rebase reversed before posting still reads its legacy status until T3.4; Park_Status is the posting truth.
      Approved_At: dt("approvedAt"), ERP_Posting_Status: list((r) => (r.status === "reversed" ? "Reversed" : (V.erpPosting as Rec)[r.erpPosting])), Reversed: bool((r) => r.status === "reversed"),
      Allocations_JSON: text((r) => JSON.stringify(r.allocations)),
      // PG Posting Set (rebase T3.1; D54, D67): every ERP number is simulated.
      Source: list(ps((p) => p.source), POSTING_LABELS.source), Activity: ref("promotion", ps((p) => p.activityId)), Round: num(ps((p) => p.round)), Attempt: num(ps((p) => p.attempt)),
      Legal_Entity: ref("legalEntity", ps((p) => p.legalEntityId)), Currency: text(ps((p) => p.currency)), Total_Gross: aed(ps((p) => p.totalGross)), Total_Base: aed(ps((p) => p.totalBase)), Total_Tax: aed(ps((p) => p.totalTax)),
      Recovery_Method: list(ps((p) => p.recoveryMethod), C.recoveryMethod), Fund_Check: list(ps((p) => p.fundCheck), C.fundCheck), Park_Status: list(ps((p) => p.parkStatus), POSTING_LABELS.parkStatus),
      Parked_At: dt(ps((p) => p.parkedAt)), ERP_Doc_Numbers: text(ps((p) => p.erpDocNumbers)), Pre_Rebase: yesOnly(ps((p) => p.preRebase)), Idempotency_Key: text(ps((p) => p.idempotencyKey)),
      Posted_At: dt(ps((p) => p.postedAt)), Reversal_Reason: text(ps((p) => p.reversalReason)), Reversed_At: dt(ps((p) => p.reversedAt)), Posted_By_Person: text(ps((p) => p.postedById)),
      ERP_Posting_Reference: text(ps((p) => (p.parkStatus === "posted" ? p.erpDocNumbers : undefined)))
    }
  },
  // PG Posting Line (new, T3.1): one row per document of a posting set.
  postingLines: {
    flow: "postingLine",
    rows: (s) => (s.postingSet?.lines ?? []).map((l: Rec, i: number) => ({ s, l, i })),
    key: (x) => x.l.id,
    fields: {
      Posting_Line_Title: text((x) => `${x.l.id} · ${(POSTING_LABELS.document as Rec)[x.l.document]}`), Posting_Set: ref("settlement", (x) => x.s.id), Line_Order: num((x) => x.i + 1),
      Document: list((x) => x.l.document, POSTING_LABELS.document), Doc_Type: text((x) => x.l.docType), Posting_Key: text((x) => x.l.postingKey), Tax_Code: text((x) => x.l.taxCode),
      Tax_Calculated: list((x) => (x.l.taxCalculated ? "Yes" : "No")), Account: text((x) => x.l.account), Amount_Base: aed((x) => x.l.amountBase), Tax_Amount: aed((x) => x.l.taxAmount), Amount_Gross: aed((x) => x.l.amountGross),
      Activity_Line: ref("promotionLine", (x) => x.l.activityLineId), ERP_Doc_No: text((x) => x.l.erpDocNo), Posting_Status: list((x) => x.l.status, POSTING_LABELS.parkStatus)
    }
  },
  claimPacks: {
    flow: "claimPack",
    fields: {
      Pack_Title: text((r, c) => `${c.get("principals", r.principalId)?.name} claim pack ${r.id}`), Pack_Reference: text("id"), Principal: ref("principal", "principalId"),
      Promotion: ref("promotion", (r) => (r.promotionIds.length === 1 ? r.promotionIds[0] : undefined)), Pack_Cadence: list("cadence", V.cadence), Pack_Period_From: date("periodStart"), Pack_Period_To: date("periodEnd"),
      Pack_Amount: aed("amount"), Promotion_Count: num((r) => r.promotionIds.length), Evidence_Coverage_Pct: derived(pct((r, c) => c.d.claimPack(r.id)?.evidenceCoverage)),
      Pack_Summary: text((r, c) => (r.narrativeId ? c.get("aiOutputs", r.narrativeId)?.text : undefined)), Principal_Confirmed_On: date("confirmedAt"),
      Confirmed_Amount: derived(aed((r) => (r.status === "confirmed" || r.status === "paid" ? r.amount : undefined))), Statement_Number: text("statementNo"), Statement_Amount: derived(aed((r) => (r.statementNo ? r.amount : undefined))),
      Payment_Amount: aed((r, c) => paymentOf(r.id, c)?.amount), Payment_Date: date((r, c) => paymentOf(r.id, c)?.paidAt), Payment_Reference: text((r, c) => paymentOf(r.id, c)?.reference)
    }
  },
  claimPackLines: {
    flow: "claimPackLine",
    rows: (p) => p.promotionIds.map((promotionId: string) => ({ p, promotionId })),
    key: (x) => `${x.p.id} · ${x.promotionId}`,
    fields: {
      Pack_Line_Title: text((x) => `${x.p.id} · ${x.promotionId}`), Claim_Pack: ref("claimPack", (x) => x.p.id), Promotion: ref("promotion", (x) => x.promotionId),
      Planned_Spend: aed((x, c) => c.get("promotions", x.promotionId)?.plannedSpend), Stores_Verified: derived(num((x, c) => c.d.execution(x.promotionId)?.verified)),
      Stores_Total: derived(num((x, c) => c.d.execution(x.promotionId)?.total)), Evidence_Coverage_Pct: derived(pct((x, c) => { const e = c.d.execution(x.promotionId); return e && e.total ? e.verified / e.total : undefined; })),
      Uplift_Pct: derived(pct((x, c) => (c.all("scorecards").some((s: Rec) => s.promotionId === x.promotionId) ? c.d.uplift(x.promotionId)?.upliftPct : undefined))),
      Pack_Line_Status: derived(list((x) => x.p.status, PACK_LINE_STATUS))
    }
  },
  disputes: {
    flow: "dispute",
    fields: {
      Dispute_Title: text((r) => `${r.id} · ${(V.disputeReason as Rec)[r.reason]} · AED ${r.amount}`),
      Promotion: ref("promotion", (r, c) => (r.claimId ? c.get("claims", r.claimId)?.promotionId : r.claimPackId ? c.get("claimPacks", r.claimPackId)?.promotionIds[0] : undefined)),
      Claim: ref("claim", "claimId"), Claim_Line: ref("claimLine", "claimLineId"), Claim_Pack: ref("claimPack", "claimPackId"), Counterparty: list((r) => (r.claimPackId ? "Principal" : "Retail Partner")),
      Raised_By: list((r, c) => (r.raisedBy.kind === "agent" ? "Distributor" : ({ principal: "Principal", retail: "Retail Partner" } as Rec)[c.get("people", r.raisedBy.personId)?.orgKind] ?? "Distributor")),
      Dispute_Reason: list("reason", V.disputeReason), Disputed_Amount: aed("amount"), Recovered_Amount: aed((r) => r.outcome?.recovered), Accepted_Amount: aed((r) => r.outcome?.accepted), Written_Off_Amount: aed((r) => r.outcome?.writtenOff),
      Raised_At: dt("raisedAt"), SLA_Days: derived(num((r) => Math.round((Date.parse(r.slaDueAt) - Date.parse(r.raisedAt)) / 864e5))), SLA_Due_Date: date("slaDueAt"), Escalated: constant(num(() => 0), 0),
      Dispute_Owner_Name: text((r, c) => { const own = r.thread.find((m: Rec) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind === "distributor"); return own ? c.get("people", own.actor.personId)?.name : undefined; }),
      Counterparty_Response: text((r, c) => r.thread.filter((m: Rec) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind !== "distributor" && !(r.raisedBy.kind === "human" && m.actor.personId === r.raisedBy.personId)).map((m: Rec) => m.body).at(-1)),
      Responded_At: dt((r, c) => r.thread.filter((m: Rec) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind !== "distributor" && !(r.raisedBy.kind === "human" && m.actor.personId === r.raisedBy.personId)).map((m: Rec) => m.at).at(-1)),
      Resolution_Outcome: derived(list((r) => { const o = r.outcome; if (!o) return undefined; if (o.recovered >= r.amount) return "Recovered"; if (o.recovered > 0) return "Partially Recovered"; if (o.writtenOff > 0) return "Written Off"; if (o.accepted > 0) return "Accepted Counter-Evidence"; return "Withdrawn"; })),
      Resolved_At: dt("resolvedAt"),
      Resolution_Note: text((r, c) => (r.outcome ? r.thread.slice(1).filter((m: Rec) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind === "distributor").map((m: Rec) => m.body).at(-1) : undefined)),
      Store_Codes: text((r) => r.storeIds.join(", ")), Thread_JSON: text((r) => JSON.stringify(r.thread)),
      // Routing (D59, T3.1): the route by reason, its owner and SLA; the Claims Analyst stays the coordinator.
      Route: ref("disputeRoute", (r) => r.route?.routeId), Route_To: list((r) => r.route?.routeTo, C.routeTo), Requires_Extra_Approval: list((r) => (r.route ? (r.route.requiresExtraApproval ? "Yes" : "No") : undefined)),
      // Kissflow users only (PG Person.Kissflow_User_Id); Owner_Person_Ids names every owner, with or without a user.
      Dispute_Owner: users((r, c) => r.route?.ownerIds.filter((pid: string) => c.get("people", pid)?.kissflowUserId)), Dispute_Category: list((r) => r.route?.category, C.disputeCategory), Owner_Person_Ids: text((r) => (r.route?.ownerIds.length ? r.route.ownerIds.join(", ") : undefined)),
      Owner_Role: text((r) => (r.route?.ownerRole ? (V.persona as Rec)[r.route.ownerRole] ?? r.route.ownerRole : undefined)), Owner_Note: text((r) => r.route?.ownerNote)
    }
  },
  scorecards: {
    flow: "scorecard",
    fields: {
      Scorecard_Title: text((r, c) => `${r.id} · ${c.get("promotions", r.promotionId)?.name}`), Promotion: ref("promotion", "promotionId"), Scorecard_Scope: constant(list(() => 0), "Overall"),
      Planned_Spend: aed((r, c) => c.get("promotions", r.promotionId)?.plannedSpend), Actual_Volume: derived(num((r, c) => c.d.uplift(r.promotionId)?.actualUnits)), Baseline_Volume: derived(num((r, c) => c.d.uplift(r.promotionId)?.baselineUnits)),
      Incremental_Volume: derived(num((r, c) => c.d.uplift(r.promotionId)?.grossIncrementalUnits)), Cannibalisation_Volume: derived(num((r, c) => c.d.uplift(r.promotionId)?.cannibalisedUnits)),
      Post_Promo_Dip_Volume: derived(num((r, c) => c.d.uplift(r.promotionId)?.dipUnits)), Baselined_Uplift_Pct: derived(pct((r, c) => c.d.uplift(r.promotionId)?.upliftPct)), Trade_ROI: derived(num((r, c) => c.d.uplift(r.promotionId)?.roi)),
      Evidence_Coverage_Pct: derived(pct((r, c) => { const e = c.d.execution(r.promotionId); return e && e.total ? e.verified / e.total : undefined; })), Reviewed_On: date("finalisedAt"),
      AI_Verdict_Narrative: text((r, c) => (r.verdictId ? c.get("aiOutputs", r.verdictId)?.text : c.all("aiOutputs").find((o: Rec) => o.recordRef.kind === "scorecard" && o.recordRef.id === r.id)?.text)),
      AI_Model: text((r, c) => (r.verdictId ? c.get("aiOutputs", r.verdictId)?.model : c.all("aiOutputs").find((o: Rec) => o.recordRef.kind === "scorecard" && o.recordRef.id === r.id)?.model))
    }
  },
  agentRuns: {
    flow: "agentRun",
    fields: {
      Run_Title: text((r) => `${r.id} · ${(V.agent as Rec)[r.agent]}`), Agent: list("agent", V.agent), Trigger_Type: list((r) => r.trigger.kind, V.trigger), Trigger_Detail: text((r) => r.trigger.event), Started_At: dt("at"),
      Run_Outcome: list((r) => (r.undoneAt ? "Undone" : (V.runOutcome as Rec)[r.outcome])), Actions_Summary: text((r) => [r.note, ...r.actions].join("\n")), Inputs_JSON: text((r) => JSON.stringify(r.inputs)),
      Actions_JSON: text((r) => JSON.stringify(r.actions)), Records_Touched: num((r) => r.recordsTouched.length), ...recordFields((r) => r.recordsTouched[0]), Policy_Values_Applied: text((r) => JSON.stringify(r.policyApplied)),
      Confidence: num("confidence"), Escalated_To_Role: text((r) => (r.escalatedTo ? (V.persona as Rec)[r.escalatedTo] : undefined)), Undo_Reference: text((r) => (r.undo ? JSON.stringify(r.undo) : undefined)),
      Undone: bool((r) => r.undoneAt !== null), Undone_At: dt("undoneAt"), Idempotency_Key: text("idempotencyKey"), AI_Tag: list("agent", AGENT_TAG), AI_Model: text("model"), Tokens_Total: num("tokens"),
      Records_Touched_JSON: text((r) => JSON.stringify(r.recordsTouched))
    }
  },
  aiOutputs: {
    flow: "aiOutput",
    fields: {
      Output_Title: text((r) => `${r.id} · ${(V.aiFeature as Rec)[r.kind]}`), AI_Feature: list("kind", V.aiFeature), ...recordFields((r) => r.recordRef), AI_Tag: list("tag"), Output_Text: text("text"), Output_Text_Arabic: text("textAr"),
      Sources: text("basis"), AI_Model: text("model"), Generated_At: dt("generatedAt"), Is_Current: bool((r) => r.state !== "stale"), AI_State: list("state", V.aiState),
      // Final pass: a live output's provenance (tokens, and the facts fingerprint it was written from) round-trips, so a
      // card reuses its stored text in the next session instead of calling the model again.
      Tokens_In: num((r) => r.live?.inputTokens), Tokens_Out: num((r) => r.live?.outputTokens),
      Output_JSON: text((r, c) => {
        const n = r.recordRef.kind === "recommendation" ? c.get("nextCycleRecommendations", r.recordRef.id) : undefined;
        const recommendation = n ? { id: n.id, scorecardId: n.scorecardId, sourcePromotionId: n.sourcePromotionId, createdPromotionId: n.createdPromotionId, createdAt: n.createdAt, agentRunId: n.agentRunId, proposedMix: n.proposedMix } : undefined;
        const live = r.live ? { factsKey: r.live.factsKey, latencyMs: r.live.latencyMs } : undefined;
        return recommendation || live ? JSON.stringify({ ...(recommendation ? { recommendation } : {}), ...(live ? { live } : {}) }) : undefined;
      })
    }
  },
  // ── the configuration layer (rebase T1.3; runs/promotion-governance/CONFIG-FLOWS.md) ─────────────────────────────
  // Titles lead with the World id ("le-main · …", the record-flow convention) except where a code is the key and the
  // id derives from it (directory key, rule code, stage code, policy key: inverse.ts reads the id back by CONFIG_ID).
  legalEntities: {
    flow: "legalEntity",
    fields: { Entity_Name: text(titled("name")), Entity_Code: text("code"), Country: text("country"), Currency_Code: text("currency"), Default_Tax_Class: text("defaultTaxClass"), Config_Status: list("status", C.configStatus) }
  },
  salesUnits: {
    flow: "salesUnit",
    fields: { Unit_Name: text(titled("name")), Unit_Code: text("code"), Unit_Type: list("unitType", C.unitType), Legal_Entity: ref("legalEntity", "legalEntityId"), Config_Status: list("status", C.configStatus) }
  },
  activityTypes: {
    flow: "activityType",
    fields: {
      Type_Name: text(titled("name")), Type_Code: text("code"), Activity_Class: list("activityClass", C.activityClass), Posting_Class: list("postingClass", C.postingClass), Proof_Rule: list("proofRule", C.proofRule),
      Optional_Steps: multi("optionalSteps", C.optionalStep), Config_Status: list("status", C.configStatus), Type_Notes: text("notes")
    }
  },
  // Approval rules share PG Authority Matrix with the legacy authority rules: a rule row is one with a Preset. The live
  // field keeps Rule_Name, Min_Amount and the hidden Required_Authority_Level required: no floor is written as 0 and
  // read back as none; the hidden level is always None.
  approvalRules: {
    flow: "authorityMatrix",
    fields: {
      Rule_Name: text(titled("name")), Min_Amount: aed((r) => r.amountMin ?? 0), Max_Amount: aed("amountMax"), Account_Tier: list("accountTier", V.accountTier), Required_Authority_Level: constant(list(() => 0), "None"),
      Rule_Order: num("order"), Rule_Notes: text("notes"), Is_Active: bool((r) => r.status === "active"), Preset: list("preset", C.preset), Rule_Process: list("process", C.ruleProcess),
      Cofunding_Min: num("cofundingMin"), Cofunding_Max: num("cofundingMax"), Principal_Workspace: list("principalWorkspace", C.workspace), Utilisation_Min: num("utilisationMin"),
      Activity_Type: ref("activityType", "activityTypeId"), Customer_Group: list("customerGroup", C.customerGroup), L1_Mode: list((r) => r.levelModes[0], C.levelMode), L2_Mode: list((r) => r.levelModes[1], C.levelMode),
      L3_Mode: list((r) => r.levelModes[2], C.levelMode), L4_Mode: list((r) => r.levelModes[3], C.levelMode), Funds_Mode: list("fundsMode", C.fundsMode), Principal_Mode: list("principalMode", C.principalMode),
      Effective_From: date("effectiveFrom"), Effective_To: date("effectiveTo")
    }
  },
  approverDirectory: {
    flow: "approverDirectory",
    fields: {
      Directory_Key: text("key"), Process_Scope: list("processScope", C.directoryScope), Position: list("position", C.position), Role_Type: list("roleType", C.directoryRoleType), Person: ref("person", "personId"),
      Legal_Entity: ref("legalEntity", "legalEntityId"), Sales_Unit: ref("salesUnit", "salesUnitId"), Principal: ref("principal", "principalId"), Customer_Group: list("customerGroup", C.customerGroup),
      Outlet_Class: list("outletClass", C.outletClass), Customer_Chain: text("customerChain"), Customer_Account: ref("retailPartner", "customerAccountId"), Priority_Rank: num("priority"),
      Effective_From: date("effectiveFrom"), Effective_To: date("effectiveTo"), Config_Status: list("status", C.configStatus), Source: list("source", C.directorySource), Notes: text("notes")
    }
  },
  delegations: {
    flow: "delegation",
    fields: {
      Delegation_Title: text(titled((r, c) => `${c.get("people", r.fromPersonId)?.name ?? r.fromPersonId} → ${c.get("people", r.toPersonId)?.name ?? r.toPersonId}`)), From_Person: ref("person", "fromPersonId"),
      To_Person: ref("person", "toPersonId"), Kind: list("kind", C.delegationKind), Position_Filter: list("position", C.position), Sales_Unit_Filter: ref("salesUnit", "salesUnitId"), Start_Date: date("startDate"),
      End_Date: date("endDate"), Reassign_Open_Tasks: bool("reassignOpenTasks"), Delegation_Status: list("status", C.delegationStatus), Applied_On: date("appliedOn"), Reverted_On: date("revertedOn"),
      Log_JSON: text((r) => (r.log.length > 0 ? JSON.stringify(r.log) : undefined))
    }
  },
  notificationRules: {
    flow: "notificationRule",
    fields: {
      Rule_Code: text("code"), Event: list("event", C.notificationEvent), Recipients_JSON: text((r) => JSON.stringify(r.recipients)), Recipients_Summary: text((r) => r.recipients.map(recipientLabel).join(", ")),
      Channel: list("channel", C.notificationChannel), Subject_EN: text("subjectEn"), Body_EN: text("bodyEn"), Subject_AR: text("subjectAr"), Body_AR: text("bodyAr"), Days_Offset: num("daysOffset"), Is_Active: bool("active")
    }
  },
  notificationLog: {
    flow: "notificationLog",
    fields: {
      Log_Subject: text(titled("subject")), Notification_Rule: ref("notificationRule", "ruleId"), Event: list("event", C.notificationEvent), Recipient_Person: ref("person", "recipientPersonId"),
      Recipient_Label: text("recipientLabel"), Channel: list("channel", C.notificationChannel), Body: text("body"), Record_Flow: text((r) => r.record.flow), Record_Id: text((r) => r.record.id), Sent_At: dt("at"),
      Delivery_Status: list("status", C.notificationStatus)
    }
  },
  stageMap: {
    flow: "stageMap",
    fields: {
      Stage_Code: text("stageCode"), Stage_Process: list("process", C.stageProcess), Native_Step_Id: text("nativeStepId"), Native_Step_Name: text("nativeStepName"), Stage_Label: text("label"),
      Spine_Stage: list("spineStage", C.spineStage), Approval_Level: num("approvalLevel"), Position: list("position", C.position), Overdue_Twin_Of: text("overdueTwinOf"), ERP_Status: text("erpStatus"),
      ERP_SendBack_Status: text("erpSendBackStatus"), ERP_Cancel_Status: text("erpCancelStatus"), Cancel_Phase: list("cancelPhase", C.cancelPhase), Open_Closed: list("openClosed", C.openClosed), Sort_Order: num("sortOrder"),
      Config_Status: list("status", C.configStatus)
    }
  },
  taxClasses: {
    flow: "taxClass",
    fields: { Tax_Class_Name: text(titled("name")), Class_Code: text("classCode"), Country: text("country"), Tax_Kind: list("kind", C.taxKind), Rate_Pct: num("ratePct"), Tax_Code: text("taxCode"), Config_Status: list("status", C.configStatus) }
  },
  glAccounts: {
    flow: "glAccount",
    fields: {
      GL_Name: text(titled("name")), Component: list("component", C.glComponent), Account_No: text("account"), Document_Type: text("documentType"), Posting_Key: text("postingKey"), Tax_Code: text("taxCode"),
      Config_Status: list("status", C.configStatus)
    }
  },
  postingRules: {
    flow: "postingRule",
    fields: {
      Rule_Label: text(titled((r) => [C.postingRuleKind[r.kind as keyof typeof C.postingRuleKind], r.principalOrigin && C.principalOrigin[r.principalOrigin as keyof typeof C.principalOrigin], r.postingClass && C.postingClass[r.postingClass as keyof typeof C.postingClass], r.fundCheck && `fund ${C.fundCheck[r.fundCheck as keyof typeof C.fundCheck]}`, r.entityCountry ?? r.customerCountry].filter(Boolean).join(" · "))),
      Rule_Kind: list("kind", C.postingRuleKind), Principal_Origin: list("principalOrigin", C.principalOrigin), Posting_Class: list("postingClass", C.postingClass), Fund_Check: list("fundCheck", C.fundCheck),
      Entity_Country: text("entityCountry"), Customer_Country: text("customerCountry"), Recovery_Method: list("method", C.recoveryMethod), Document_Type: text("documentType"), Posting_Key: text("postingKey"),
      Debit_Note_Required: bool("debitNoteRequired"), Tax_Code: text("taxCode"), Tax_Calculated: bool("taxCalculated"), Config_Status: list("status", C.configStatus), Rule_Notes: text("notes")
    }
  },
  principalMargins: {
    flow: "principalMargin",
    fields: {
      Margin_Label: text(titled((r, c) => `${c.get("principals", r.principalId)?.name ?? r.principalId} · ${r.activityTypeId ? (c.get("activityTypes", r.activityTypeId)?.name ?? r.activityTypeId) : C.activityClass[r.activityClass as keyof typeof C.activityClass]}`)),
      Principal: ref("principal", "principalId"), Activity_Class: list("activityClass", C.activityClass), Activity_Type: ref("activityType", "activityTypeId"), Margin_Pct: num("marginPct"), Config_Status: list("status", C.configStatus)
    }
  },
  disputeRoutes: {
    flow: "disputeRoute",
    fields: {
      Route_Name: text(titled("label")), Reason: list("reason", C.disputeReason), Dispute_Category: list("category", C.disputeCategory), Counterparty: list("counterparty", C.counterparty), Route_To: list("routeTo", C.routeTo),
      Requires_Extra_Approval: bool("requiresExtraApproval"), SLA_Days: num("slaDays"), Is_Active: bool("active")
    }
  },
  // Policy keys share PG Policy with the tolerance and agent rows; the value is JSON (its type varies by key), with
  // the number copied to Numeric_Value for Kissflow's own views.
  policySettings: {
    flow: "policy",
    fields: {
      Policy_Name: text("label"), Policy_Key: text("key"), Value_JSON: text((r) => JSON.stringify(r.value)), Numeric_Value: num((r) => (typeof r.value === "number" ? r.value : undefined)), Value_Unit: text("unit"),
      Policy_Group: list("group", C.policyGroup), Is_Assumption: bool("assumption"), Is_Locked: bool("locked"), Policy_Description: text("note")
    }
  },
  activity: {
    flow: "activityLog",
    fields: {
      Log_Title: text((r) => `${r.id} · ${r.summary}`), Occurred_At: dt("at"), Actor_Type: list((r) => r.actor.kind, V.actorType), Actor_Name: text((r, c) => actorName(r.actor, c)),
      Actor_Role: text((r, c) => (r.actor.kind === "human" ? (V.persona as Rec)[c.get("people", r.actor.personId)?.role] : "Agent")), Agent: list((r) => (r.actor.kind === "agent" && r.actor.agent !== "rebate_accruer" ? r.actor.agent : undefined), V.agent),
      Action: text("action"), ...recordFields((r) => r.recordRef), Detail: text("summary"), Reason: text("note")
    }
  }
};

/** World collections whose records are carried on another flow's rows: a change to one is a change to its host. */
export const MERGED_INTO: Partial<Record<CollectionKey, (r: Rec, c: View) => Array<{ collection: CollectionKey; id: string }>>> = {
  tradeTerms: (t) => [{ collection: "promotions", id: t.promotionId }],
  creditNotes: (n) => [{ collection: "settlements", id: n.settlementId }],
  paymentConfirmations: (p) => [{ collection: "claimPacks", id: p.claimPackId }],
  nextCycleRecommendations: (n) => [...(n.createdPromotionId ? [{ collection: "promotions" as const, id: n.createdPromotionId }] : []), { collection: "promotions", id: n.sourcePromotionId }, ...(n.rationaleId ? [{ collection: "aiOutputs" as const, id: n.rationaleId }] : [])]
};
/** Rows derived from a collection besides its own (the claim document of a claim, the lines of a pack, a Requested envelope). */
const ALSO: Partial<Record<CollectionKey, Array<keyof typeof MAP>>> = {
  claims: ["claimDocuments"], claimPacks: ["claimPackLines"], envelopeRequests: ["requestedEnvelopes"], settlements: ["postingLines"], agreements: ["agreementTerms", "agreementAnnexures"],
  rebateSettlements: ["rebatePostingSets", "rebatePostingLines"]
};

function rowsFor(mapKey: keyof typeof MAP, collection: CollectionKey, r: Rec, c: View): FwdRow[] {
  const m = MAP[mapKey];
  if (m === undefined) return [];
  if (m.filter && !m.filter(r, c)) return [];
  const xs = m.rows ? m.rows(r, c) : [r];
  return xs.map((x) => {
    const fields: Record<string, KfValue> = {};
    const der = new Set<string>();
    for (const [id, s] of Object.entries(m.fields)) {
      let v: KfValue | undefined;
      const flowOf = (s as Spec & { flowOf?: (r: Rec, c: View) => FlowKey | undefined }).flowOf;
      if (flowOf !== undefined) {
        const f = flowOf(x, c), host = s.get(x, c);
        v = f === undefined || host === undefined || host === null ? undefined : transform({ ...s, t: "kfid", flow: f }, host, c);
      } else v = transform(s, s.get(x, c), c);
      if (v !== undefined) fields[id] = v;
      if (s.derived) der.add(id);
    }
    return { flow: m.flow, key: m.key ? m.key(x, c) : String(r.id), fields, derived: der, source: { collection, id: String(r.id) } };
  });
}

/** Every Kissflow row one World record stands for (its own flow's rows plus any rows derived from it). */
export function forwardRecord(collection: CollectionKey, r: Rec, c: View): FwdRow[] {
  const own = MAP[collection] !== undefined ? rowsFor(collection, collection, r, c) : [];
  return [...own, ...(ALSO[collection] ?? []).flatMap((k) => rowsFor(k, collection, r, c))];
}

/** Every Kissflow row of a whole world (the simulated Kissflow's seed): flow → rows, in the reader's flow order. */
export function forwardWorld(world: World, offsetMs = 0): FwdRow[] {
  const c = designView(world, offsetMs);
  return (Object.keys(world) as CollectionKey[]).flatMap((k) => (world[k] as Rec[]).flatMap((r) => forwardRecord(k, r, c)));
}

/** Where a World record's process item should stand (mapping.mjs TARGETS, with the services' own stages). */
export interface StepTarget {
  step: string;
  /** Inside a parallel block: every step that must be open after the write (the finance rework's arms, T3.3). */
  steps?: string[];
  /** stop at `step`; reject (a refusal: rejected, void); withdraw (the initiator pulls a discarded draft back); stay. */
  action: "stop" | "reject" | "withdraw" | "stay";
}
/**
 * Where a trade activity's item stands on the T2.1 graph: the native step its stage code names (PG Stage Map's frozen
 * native step names, equal to the blueprint's). ACT.DONE is the completed item; ACT.CANCELLED before approval is the
 * initiator's withdraw (Reject is hidden on business steps, P7), or, for a draft never submitted, the draft re-titled
 * "[RETIRED]" where it stands (Kissflow cannot withdraw or reject a never-submitted draft).
 */
export function activityTarget(r: Rec): StepTarget {
  const code = r.tradeActivity.stageCode as string;
  if (code === "ACT.DONE") return { step: "Closed", action: "stop" };
  if (code === "ACT.CANCELLED") {
    if (isRetiredDraft(r)) return { step: "Request", action: "stay" };
    // Phase 4: a cancel through a change request walks the cancellation branch to Cancelled, where the final actor rejects
    // it in the same session with the reason (PHASE45-FLOWS.md); before approval an activity is withdrawn as before.
    return r.tradeActivity.cancellation?.activityCancelled === true && r.tradeActivity.cancellation.cancelRaisedStage ? { step: "Cancelled", action: "reject" } : { step: "", action: "withdraw" };
  }
  const arms: string[] = r.tradeActivity.finance?.openArms ?? [];
  if (arms.length > 1) return { step: stepByCode("promotion", arms[0])?.name ?? arms[0], steps: arms.map((a) => stepByCode("promotion", a)?.name ?? a), action: "stop" };
  return { step: stepByCode("promotion", code)?.name ?? code, action: "stop" };
}

/**
 * Where a deduction stands on the PG Deduction graph (rebase T3.1): the native step its stage code names; DED.DONE is
 * the completed item. Reject is hidden on every step (P7), so a void claim is completed with the [VOID] note instead.
 * A claim read before the rebase (no deduction group) stands at Matching until it closes.
 */
export function deductionTarget(r: Rec): StepTarget {
  if (r.status === "void") return { step: "Closed", action: "stop" };
  if (r.deduction === undefined) return r.status === "closed" ? { step: "Closed", action: "stop" } : { step: "Matching", action: "stay" };
  const code = r.deduction.stageCode as string;
  if (code === "DED.DONE") return { step: "Closed", action: "stop" };
  return { step: stepByCode("claim", code)?.name ?? code, action: "stop" };
}

export function processTarget(collection: CollectionKey, r: Rec, c: View): StepTarget | null {
  switch (collection) {
    case "promotions": {
      if (r.tradeActivity !== undefined) return activityTarget(r);
      // A record without trade-activity fields is a legacy item from before the rebase: its steps are the legacy graph's,
      // which the published T2.1 graph no longer has. The writer refuses to move such an item (T2.5 retires them).
      const tt = termsOf(r.id, c);
      if (r.status === "rejected") return { step: "", action: "reject" };
      if (r.status === "withdrawn") return { step: "", action: "withdraw" };
      switch (r.stage) {
        case "proposal": return { step: "Proposal", action: "stop" };
        // The three-party agreement is Kissflow's parallel Principal / Retail Partner arms: once agreed, the plan waits at Build.
        case "budget": return { step: r.proposalAgreedAt ? "Build" : "Proposal", action: "stop" };
        case "build": return { step: "Build", action: "stop" };
        case "approve": return { step: r.status === "pending_authority" ? "Authority Approval" : "Funds Approval", action: "stop" };
        case "publish": return { step: tt?.status === "sent" ? "Terms Acceptance" : "Publish Terms", action: "stop" };
        case "readiness": return { step: "Stock Readiness", action: "stop" };
        case "execute": return { step: "Execution", action: "stop" };
        case "claim": case "settle": return { step: "Claim and Settlement", action: "stop" };
        case "review": return { step: "Review", action: "stop" };
        case "closed": return { step: "Closed", action: "stop" };
      }
      return null;
    }
    case "envelopeRequests":
      return ({ draft: { step: "Request", action: "stop" }, pending: { step: "Principal Approval", action: "stop" }, approved: { step: "Closed", action: "stop" }, rejected: { step: "", action: "reject" } } as Record<string, StepTarget>)[r.status] ?? null;
    case "claims":
      return deductionTarget(r);
    case "agreements":
      // Each stage code names its native step (PHASE45-FLOWS.md); Closed is the completed item.
      return r.stageCode === "AGR.CLOSED" ? { step: "Closed", action: "stop" } : { step: stepByCode("agreement", r.stageCode)?.name ?? r.stageCode, action: "stop" };
    case "rebateSettlements":
      return r.stageCode === "REB.DONE" ? { step: "Closed", action: "stop" } : { step: stepByCode("rebateSettlement", r.stageCode)?.name ?? r.stageCode, action: "stop" };
    case "changeRequests":
      // Submit completes at once (the guard step runs only for M3, which the POC never writes, D125).
      return r.stageCode === "CHG.DONE" ? { step: "Closed", action: "stop" } : { step: "Request", action: "stay" };
    case "claimPacks":
      return ({
        draft: { step: "Prepare", action: "stop" }, submitted: { step: "Principal Confirmation", action: "stop" }, disputed: { step: "Principal Confirmation", action: "stop" }, paid: { step: "Closed", action: "stop" },
        withdrawn: { step: "", action: "withdraw" }, confirmed: { step: r.statementNo ? "Payment Confirmation" : "Statement of Account", action: "stop" }
      } as Record<string, StepTarget>)[r.status] ?? null;
    default:
      return null;
  }
}

/** The board status a dispute stands in (the Kissflow item-status names). */
export const disputeStatusName = (r: Rec): string => (V.disputeStatus as Rec)[r.status];

/** The process flows and the World collection that holds each item. */
export const PROCESS_COLLECTION: Partial<Record<FlowKey, CollectionKey>> = { promotion: "promotions", envelopeRequest: "envelopeRequests", claim: "claims", claimPack: "claimPacks", changeRequest: "changeRequests", agreement: "agreements", rebateSettlement: "rebateSettlements" };
export const isProcessFlow = (f: FlowKey): boolean => FLOWS[f].family === "process";
