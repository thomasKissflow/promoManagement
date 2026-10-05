// The trade activity on the new spine, for screens (rebase T2.4, design v2 §2.4–2.5, §5): who acts on the current step
// in this session (D30: in the one-account demo the presenter holds every role and approver slot, so a move on someone
// else's step collapses to the presenter's own and the screen says so), the approval route with names and reasons
// (a live preview before submit, the routing of record after), the approval SLA, the level queue, the re-approval
// marker, the spine from PG Stage Map and the in-app notices from the log. Everything is computed by the engines; no
// screen guesses a person or a stage.
import {
  activityRoutingItem, approvalLevels, envelopeWithPlan, isTradeActivity, routingInputsFor, settingValue, levelOfStage, levelStage, positionLabel, routeActivity, approvalSla, stageAssignees, stageAssigneesAt, type LevelRouting, type ActivityRoutingOutcome
} from "@/domain/engines";
import {
  APPROVAL_LEVELS, LEVEL_STAGE_CODES, SPINE_STAGES, type ActivityStageCode, type ApprovalLevel, type Id, type NotificationLogEntry, type Promotion, type RoleKey, type SpineStage, type TradeActivity, type World
} from "@/domain/types";
import { CONFIG_LABELS } from "@/domain/types";
import { formatDate } from "@/lib/format";

/** What the activity views read: the plan, the people and masters, the routing configuration and the outbox. */
export const ACTIVITY_VIEW_KEYS = [
  "promotions", "promotionLines", "people", "retailPartners", "principals", "brands", "supportEnvelopes", "claims", "claimLines", "settlements",
  "approvalRules", "approverDirectory", "delegations", "stageMap", "policySettings", "salesUnits", "legalEntities", "activityTypes", "notificationLog", "notificationRules"
] as const;
export type ActivityViewSlice = Pick<World, (typeof ACTIVITY_VIEW_KEYS)[number]>;

const nameOf = (w: Pick<World, "people">, id: Id): string => w.people.find((x) => x.id === id)?.name ?? id;
const DAY = 86_400_000;

/** The stage's business label from PG Stage Map (relabels show here), else the code. */
export function stageLabel(w: Pick<World, "stageMap">, code: ActivityStageCode): string {
  return w.stageMap.find((r) => r.stageCode === code && r.status === "active")?.label ?? code;
}

/** The position a level resolves ("Key Account Lead"), from the stage map; "Level n" when the map names none. */
export function levelTitle(w: Pick<World, "stageMap">, level: ApprovalLevel): string {
  const position = levelStage(w.stageMap, "activity", level)?.position ?? null;
  return position === null ? `Level ${level}` : positionLabel(position);
}

export const activityOf = (p: Promotion | undefined): TradeActivity | null => (p !== undefined && isTradeActivity(p) ? p : null);

// ── Who acts in this session ──────────────────────────────────────────────────────────────────────────────────────

export interface ActingAs {
  personId: Id;
  name: string;
  /** The session's own person holds the step. */
  self: boolean;
  /** Who holds the step, in words ("Level 1 approvers"). */
  holds: string;
  /** Shown when the move is applied for another assignee (the one-account demo collapse, D30). */
  note: string | null;
}

/** The demo note (design §2.5): the presenter is every assignee, so a hand-off to the assignee is applied at once. */
export const DEMO_COLLAPSE_NOTE = "Applied now because you are also the current assignee: in this one-account demo the presenter holds every role and approver slot (D30).";

/**
 * The person this session acts as on the activity's current step: its own person when it holds the step, else the
 * assignee asked for (`prefer`, e.g. the escalation on an overdue twin), else the first assignee, with the demo note.
 * Null when nobody holds the step (an ended activity, or a stage this phase does not drive).
 */
export function actingAs(p: TradeActivity, w: Pick<World, "people">, sessionPersonId: Id, prefer?: Id | null): ActingAs | null {
  const a = stageAssignees(p, w);
  if (a.personIds.length === 0) return null;
  if (a.personIds.includes(sessionPersonId) && (prefer === undefined || prefer === null || prefer === sessionPersonId)) return { personId: sessionPersonId, name: nameOf(w, sessionPersonId), self: true, holds: a.label, note: null };
  const id = prefer !== undefined && prefer !== null && a.personIds.includes(prefer) ? prefer : (a.personIds[0] as Id);
  return { personId: id, name: nameOf(w, id), self: id === sessionPersonId, holds: a.label, note: id === sessionPersonId ? null : DEMO_COLLAPSE_NOTE };
}

/**
 * The same for one step of the activity that may not be its stage code: an arm of the finance rework (several steps are
 * open at once, each with its own holder), so the screen acts as that arm's holder.
 */
export function actingAtStage(p: TradeActivity, code: ActivityStageCode, w: Pick<World, "people">, sessionPersonId: Id): ActingAs | null {
  const a = stageAssigneesAt(p, code, w);
  if (a.personIds.length === 0) return null;
  if (a.personIds.includes(sessionPersonId)) return { personId: sessionPersonId, name: nameOf(w, sessionPersonId), self: true, holds: a.label, note: null };
  const id = a.personIds[0] as Id;
  return { personId: id, name: nameOf(w, id), self: false, holds: a.label, note: DEMO_COLLAPSE_NOTE };
}

// ── The approval route ───────────────────────────────────────────────────────────────────────────────────────────

export type RouteState = "done" | "current" | "next" | "blocked";

export interface RouteStepView {
  key: "submit" | "funds" | "l1" | "l2" | "l3" | "l4" | "principal" | "approved";
  label: string;
  /** Names, joined with "or" for joint approvers. */
  who: string;
  /** The role or position ("Key Account Lead"). */
  role: string;
  /** Why the step runs or who it is, from the routing engine. */
  why: string;
  state: RouteState;
  /** "Approved by Farah Mansour on 24 Sep 2026", when decided. */
  decided: string | null;
}

export interface ActivityRouteView {
  /** "preview": routed live as if submitted now; "record": the routing of record, frozen at submit. */
  source: "preview" | "record";
  steps: RouteStepView[];
  blocked: boolean;
  blockReasons: string[];
  warnings: string[];
  /** "Funds review; L1 Key Account Lead: Farah Mansour; …". */
  explanation: string;
  /** The preset's label ("Governed"). */
  preset: string;
  /** The engine's levels (the bounce check reads them); empty for the routing of record. */
  levels: LevelRouting[];
  /** Where a submit now would land (preview only). */
  lands: ActivityStageCode | null;
}

/** Envelope use with the plan (%), the routing input the approval rules read; null without an envelope. */
export function utilisationWithPlan(p: Promotion, w: Pick<World, "supportEnvelopes" | "promotions" | "claims" | "claimLines" | "settlements">): number | null {
  try {
    return envelopeWithPlan(p, w.supportEnvelopes, w).utilisationWithPreview * 100;
  } catch {
    return null;
  }
}

const STEP_OF: Partial<Record<ActivityStageCode, RouteStepView["key"]>> = {
  "ACT.REQ": "submit", "ACT.UPLOAD": "submit", "ACT.PRE": "submit", "ACT.PRINCIPAL_RET": "submit", "ACT.FUNDS": "funds",
  "ACT.L1": "l1", "ACT.L1_OD": "l1", "ACT.L2": "l2", "ACT.L2_OD": "l2", "ACT.L3": "l3", "ACT.L3_OD": "l3", "ACT.L4": "l4", "ACT.L4_OD": "l4", "ACT.PRINCIPAL": "principal"
};
const BEFORE_APPROVAL = new Set<ActivityStageCode>(Object.keys(STEP_OF) as ActivityStageCode[]);

/** The routing trigger a submit from here would use. */
const triggerOf = (p: TradeActivity) => (p.tradeActivity.stageCode === "ACT.PRINCIPAL_RET" ? "principal_return" : p.tradeActivity.sendBackCount > 0 ? "resubmit" : "submit") as "submit" | "resubmit" | "principal_return";

/**
 * The approval route of an activity with names and reasons: at the initiator's step a live preview (the routing engine
 * as if submitted now, under the active preset), after submit the routing of record and who decided what.
 */
export function activityRoute(p: TradeActivity, w: ActivityViewSlice, asOf: string): ActivityRouteView {
  const ta = p.tradeActivity;
  const atStart = ta.stageCode === "ACT.REQ" || ta.stageCode === "ACT.UPLOAD" || ta.stageCode === "ACT.PRINCIPAL_RET" || ta.routing === null;
  const ended = ta.stageCode === "ACT.CANCELLED";
  let outcome: ActivityRoutingOutcome | null = null;
  if (atStart && !ended) {
    // A principal return keeps the principal step: routeActivity forces it, as the writer does at resubmit.
    outcome = routeActivity(p, w, asOf, { trigger: triggerOf(p), utilisationPct: utilisationWithPlan(p, w) });
  }
  const routing = outcome?.routing ?? ta.routing;
  const levels = outcome?.levels ?? ta.levels;
  // Why each level runs: the approval rules that set it, under the preset it was (or would be) routed under.
  const preset = routing?.snapshot.preset ?? settingValue(w.policySettings, "routing.preset");
  const plan = approvalLevels(w.approvalRules, activityRoutingItem(p, routing?.inputs ?? routingInputsFor(p, w, utilisationWithPlan(p, w))), { preset, asOf: routing?.routedAt ?? asOf, stageMap: w.stageMap });
  const ruleWhy = (level: ApprovalLevel): string => {
    const names = (plan.levels.find((l) => l.level === level)?.ruleIds ?? []).map((id) => w.approvalRules.find((r) => r.id === id)?.name ?? id);
    return names.length === 0 ? "" : `Runs by the rule${names.length === 1 ? "" : "s"}: ${names.join("; ")}. `;
  };
  const owner = nameOf(w, p.ownerId);
  const finance = w.people.filter((x) => x.role === "finance" && (x.status ?? "active") === "active").map((x) => x.name);
  const principalPeople = w.people.filter((x) => x.role === "principal" && x.orgId === p.principalId).map((x) => x.name);
  const principalName = w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId;
  const currentKey = ended ? null : (STEP_OF[ta.stageCode] ?? "approved");
  const order: RouteStepView["key"][] = ["submit", "funds", "l1", "l2", "l3", "l4", "principal", "approved"];
  const stateOf = (k: RouteStepView["key"]): RouteState => {
    if (currentKey === null) return "done";
    if (currentKey === "approved" && k === "approved") return BEFORE_APPROVAL.has(ta.stageCode) ? "next" : ta.stageCode === "ACT.APPROVED" ? "current" : "done";
    const i = order.indexOf(k);
    const c = order.indexOf(currentKey);
    return i < c ? "done" : i === c ? "current" : "next";
  };
  const steps: RouteStepView[] = [
    { key: "submit", label: ta.stageCode === "ACT.PRINCIPAL_RET" ? "Resubmit" : "Submit", who: owner, role: "Initiator", why: "Routing runs in this session at submit and fills the approver fields", state: stateOf("submit"), decided: null }
  ];
  if (routing?.fundsReview === true) {
    const funds = [...p.approvals].reverse().find((a) => a.step === "funds" && a.decision !== "sent_back");
    steps.push({ key: "funds", label: "Funds review", who: finance.join(" or ") || "Commercial Finance", role: "Commercial Finance", why: outcome?.result.funds.runs === true || routing.fundsReview ? fundsWhy(routing.inputs.utilisationPct) : "", state: stateOf("funds"), decided: funds !== undefined && stateOf("funds") === "done" ? `${funds.decision === "approved_with_note" ? "Approved with note" : "Approved"} by ${nameOf(w, funds.byId)} on ${formatDate(funds.at)}` : null });
  }
  for (const level of APPROVAL_LEVELS) {
    const slot = levels[level - 1];
    const lr = outcome?.result.levels.find((l) => l.level === level);
    const k = `l${level}` as RouteStepView["key"];
    const note = lr !== undefined ? (lr.explanation[lr.explanation.length - 1] ?? "") : (routing?.levelNotes[level - 1] ?? "");
    if (lr !== undefined && lr.status === "blocked") {
      steps.push({ key: k, label: `Level ${level}`, who: "No approver found", role: levelTitle(w, level), why: note, state: "blocked", decided: null });
      continue;
    }
    if (slot === undefined || slot.approverIds.length === 0) continue;
    const decided = slot.approvedById !== null && slot.approvedAt !== null ? `Approved by ${nameOf(w, slot.approvedById)} on ${formatDate(slot.approvedAt)}` : null;
    const escalation = slot.escalationIds.length > 0 ? ` Escalation: ${slot.escalationIds.map((id) => nameOf(w, id)).join(" or ")}.` : "";
    steps.push({ key: k, label: `Level ${level}`, who: slot.approverIds.map((id) => nameOf(w, id)).join(" or "), role: levelTitle(w, level), why: `${ruleWhy(level)}${note}${escalation}`.trim(), state: stateOf(k), decided });
  }
  if (routing?.principalStep === true) {
    const d = ta.principalDecision;
    steps.push({
      key: "principal", label: "Principal approval", who: principalPeople.join(" or ") || principalName, role: principalName,
      why: ta.stageCode === "ACT.PRINCIPAL_RET" ? "Back through the internal levels from level 1, then the principal who returned it" : `Co-funded at ${ta.cofundingPct ?? 0}% and ${principalName} has workspace access, so it approves after the internal levels`,
      state: stateOf("principal"), decided: d !== null && d.outcome === "approved" && stateOf("principal") === "done" ? `Approved by ${nameOf(w, d.byId)} on ${formatDate(d.at)}` : null
    });
  }
  steps.push({ key: "approved", label: "Approved", who: "Agreement issued", role: ta.customerEngagement === "portal" ? "Customer accepts on the portal" : "Customer notified", why: "The plan is locked; terms go to the customer", state: stateOf("approved"), decided: null });
  return {
    source: outcome !== null ? "preview" : "record",
    steps,
    blocked: outcome?.blocked ?? false,
    blockReasons: outcome?.blockReasons ?? [],
    warnings: outcome?.warnings ?? [],
    explanation: routing?.explanation ?? "",
    preset: CONFIG_LABELS.preset[preset],
    levels: outcome?.result.levels ?? [],
    lands: outcome?.nextStage ?? null
  };
}

function fundsWhy(utilisationPct: number | null): string {
  return utilisationPct === null ? "The approval rules ask for funds review" : `The approval rules ask for funds review; the envelope is at ${Math.round(utilisationPct * 10) / 10}% with this plan`;
}

// ── The approval SLA ─────────────────────────────────────────────────────────────────────────────────────────────

export interface SlaView {
  level: ApprovalLevel;
  dueAt: string;
  overdue: boolean;
  inTwin: boolean;
  /** "Due in 2 days", "Overdue by 1 day", "3 days in the overdue step" (the queue badges the escalation itself). */
  text: string;
  tone: "neutral" | "attention" | "critical";
  /** Whole days since the level was entered. */
  ageDays: number;
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** The current level's SLA in words, from policy sla.approvalDays (null outside a level). */
export function slaView(p: TradeActivity, w: Pick<World, "policySettings">, asOf: string): SlaView | null {
  const sla = approvalSla(p, w.policySettings, asOf);
  if (sla === null) return null;
  const now = Date.parse(asOf);
  const ageDays = Math.max(0, Math.floor((now - Date.parse(sla.enteredAt)) / DAY));
  if (sla.inTwin) return { level: sla.level, dueAt: sla.dueAt, overdue: true, inTwin: true, text: `${days(ageDays)} in the overdue step`, tone: "critical", ageDays };
  const left = Date.parse(sla.dueAt) - now;
  if (left < 0) return { level: sla.level, dueAt: sla.dueAt, overdue: true, inTwin: false, text: `Overdue by ${days(Math.max(1, Math.floor(-left / DAY)))}`, tone: "critical", ageDays };
  const d = Math.floor(left / DAY);
  return { level: sla.level, dueAt: sla.dueAt, overdue: false, inTwin: false, text: d === 0 ? "Due today" : `Due in ${days(d)}`, tone: d <= 1 ? "attention" : "neutral", ageDays };
}

/** Why a level is being decided again (design §5: re-approvals are marked). */
export function reapprovalOf(p: TradeActivity): string | null {
  const ta = p.tradeActivity;
  if (levelOfStage(ta.stageCode) === null) return null;
  if (ta.principalDecision?.outcome === "disputed") return "Re-approval after the principal's return";
  if (ta.sendBackCount > 0) return "Re-approval after a send-back";
  return null;
}

// ── The level queue ──────────────────────────────────────────────────────────────────────────────────────────────

export interface LevelQueueItem {
  id: Id;
  name: string;
  partnerName: string;
  amount: number;
  level: ApprovalLevel;
  overdue: boolean;
  approverNames: string[];
  escalationNames: string[];
  sla: SlaView | null;
  reapproval: string | null;
  start: string;
}

export interface LevelGroup {
  level: ApprovalLevel;
  title: string;
  items: LevelQueueItem[];
}

/** Every activity waiting at an approval level, grouped by level; within a level the escalated first, then the overdue, then the oldest. */
export function levelQueue(w: ActivityViewSlice, asOf: string): LevelGroup[] {
  const at = w.promotions.filter(isTradeActivity).filter((p) => levelOfStage(p.tradeActivity.stageCode) !== null);
  return APPROVAL_LEVELS.map((level) => {
    const items = at
      .filter((p) => levelOfStage(p.tradeActivity.stageCode)?.level === level)
      .map((p): LevelQueueItem => {
        const slot = p.tradeActivity.levels[level - 1];
        const lv = levelOfStage(p.tradeActivity.stageCode);
        return {
          id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, amount: p.plannedSpend, level,
          overdue: lv?.overdue ?? false, approverNames: (slot?.approverIds ?? []).map((id) => nameOf(w, id)), escalationNames: (slot?.escalationIds ?? []).map((id) => nameOf(w, id)),
          sla: slaView(p, w, asOf), reapproval: reapprovalOf(p), start: p.start
        };
      })
      .sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(b.sla?.overdue ?? false) - Number(a.sla?.overdue ?? false) || (b.sla?.ageDays ?? 0) - (a.sla?.ageDays ?? 0) || a.id.localeCompare(b.id));
    return { level, title: levelTitle(w, level), items };
  });
}

/** The twin a level escalates into, for words ("Approval level 2 – overdue"). */
export const twinOf = (level: ApprovalLevel): ActivityStageCode => LEVEL_STAGE_CODES[level].overdue;

// ── The spine (PG Stage Map) ─────────────────────────────────────────────────────────────────────────────────────

export interface SpineStep {
  key: SpineStage;
  label: string;
  state: "done" | "current" | "future";
}

/** The spine stages an activity walks in Phase 2 order, from the stage map row of its current code; cancelled only when it ended there. */
export function spineOf(p: TradeActivity, w: Pick<World, "stageMap">): SpineStep[] {
  const current = w.stageMap.find((r) => r.stageCode === p.tradeActivity.stageCode)?.spineStage ?? "request";
  const shown = SPINE_STAGES.filter((s) => s.key !== "routing" && (s.key !== "cancelled" || current === "cancelled"));
  const i = shown.findIndex((s) => s.key === current);
  return shown.map((s, k) => ({ key: s.key, label: s.label, state: current === "cancelled" ? (s.key === "cancelled" ? "current" : "future") : k < i ? "done" : k === i ? "current" : "future" }));
}

// ── In-app notices ───────────────────────────────────────────────────────────────────────────────────────────────

export interface NoticeView {
  entry: NotificationLogEntry;
  /** Who it is for ("Farah Mansour"). */
  forName: string;
}

/**
 * The notices for a role, newest first (in-app, and the simulated emails, which land in the same log): entries addressed to the role's people (the presenter holds every
 * approver slot, so the Approver sees every level's notices; an external role sees only its organisation's people).
 */
export function noticesFor(w: Pick<World, "notificationLog" | "people">, role: RoleKey, orgId: Id | null, limit = 20): NoticeView[] {
  const ids = new Set(w.people.filter((x) => x.role === role && (orgId === null || x.orgId === orgId)).map((x) => x.id));
  return w.notificationLog
    .filter((e) => e.recipientPersonId !== null && ids.has(e.recipientPersonId))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .slice(0, limit)
    .map((entry) => ({ entry, forName: entry.recipientLabel }));
}
