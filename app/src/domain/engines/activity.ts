// The trade activity backbone (rebase design v2 §2.4, Phase 2): routing at submit into the approver fields
// (Level_n_Approver / _Escalation, Routing_JSON, Routing_Hash), re-verification at every approval (P2's F1: the fields
// are editable at Start, so each approval checks the hash, the fields against Routing_JSON, the directory behind every
// person, the item against what was routed, and a fresh resolution), the Phase 2 graph (which stage a completed step
// leads to, send-back targets) and the approval SLA the Deadline Shepherd reads. Pure: asOf is passed in, no I/O.
import {
  APPROVAL_LEVELS, DIRECTORY_SCOPE_KEYS, LEVEL_STAGE_CODES, type ActivityLevelSlot, type ActivityRouting, type ActivityStageCode, type ApprovalLevel, type ApprovalPresetKey,
  type Id, type IsoDateTime, type PolicySetting, type Promotion, type RoutingTrigger, type TradeActivity, type TradeActivityFields, type World
} from "@/domain/types";
import { addDays } from "@/lib/time";
import { levelStage, positionLabel, routeItem, routingDrift, verifyRouting, type RoutingData, type RoutingItem, type RoutingResult } from "./routing";
import { settingValue } from "./settings";

/** What routing a trade activity reads: the configuration slices, the people, and the account and principal masters. */
export type ActivityRoutingData = RoutingData & Pick<World, "retailPartners" | "principals">;

export const isTradeActivity = (p: Promotion): p is TradeActivity => p.tradeActivity !== undefined;

/** The level an approval stage belongs to, and whether it is the overdue twin; null outside L1–L4. */
export function levelOfStage(code: ActivityStageCode): { level: ApprovalLevel; overdue: boolean } | null {
  for (const level of APPROVAL_LEVELS) {
    if (LEVEL_STAGE_CODES[level].primary === code) return { level, overdue: false };
    if (LEVEL_STAGE_CODES[level].overdue === code) return { level, overdue: true };
  }
  return null;
}

// ── Routing at submit ──────────────────────────────────────────────────────────────────────────────────────────

/** The routing facts read from the masters at routing time: the account's tier and the principal's workspace. */
export function routingInputsFor(p: Pick<Promotion, "partnerId" | "principalId">, data: Pick<World, "retailPartners" | "principals">, utilisationPct: number | null): ActivityRouting["inputs"] {
  return {
    utilisationPct,
    accountTier: data.retailPartners.find((r) => r.id === p.partnerId)?.tier ?? null,
    principalWorkspace: data.principals.find((x) => x.id === p.principalId)?.workspaceAccess ?? true
  };
}

/** The routing engine's view of an activity. A missing co-funding routes as 0% (stricter under "≠ 100" rules); the bounce check flags it. */
export function activityRoutingItem(p: TradeActivity, inputs: ActivityRouting["inputs"]): RoutingItem {
  const ta = p.tradeActivity;
  return {
    id: p.id,
    process: ta.activityOrigin === "retroactive" ? "retro" : "activity",
    initiatorId: p.ownerId,
    scope: {
      legalEntityId: ta.legalEntityId, salesUnitId: ta.salesUnitId, principalId: p.principalId, customerGroup: ta.customerGroup, outletClass: ta.outletClass,
      customerChain: ta.customerChain, customerAccountId: p.partnerId
    },
    activityTypeId: ta.activityTypeId,
    accountTier: inputs.accountTier,
    cofundingPct: ta.cofundingPct ?? 0,
    amount: p.plannedSpend,
    utilisationPct: inputs.utilisationPct,
    principalWorkspace: inputs.principalWorkspace
  };
}

/** The data with another approval preset active (re-verification replays the preset the item was routed under). */
function withPreset<D extends RoutingData>(data: D, preset: ApprovalPresetKey | undefined): D {
  if (preset === undefined || settingValue(data.policySettings, "routing.preset") === preset) return data;
  const row: PolicySetting = data.policySettings.find((s) => s.key === "routing.preset") ?? {
    id: "pol-routing-preset", key: "routing.preset", value: preset, label: "Approval preset", group: "routing", unit: null, assumption: false, locked: false, note: ""
  };
  return { ...data, policySettings: [...data.policySettings.filter((s) => s.key !== "routing.preset"), { ...row, value: preset }] };
}

export interface ActivityRoutingOutcome {
  result: RoutingResult;
  routing: ActivityRouting;
  /** The four approver slots to write: approvers and escalation from the routing, no SLA flag, no decision yet. */
  levels: ActivityLevelSlot[];
  principalWorkspace: boolean;
  blocked: boolean;
  blockReasons: string[];
  warnings: string[];
  /** Where the submit lands (the current stage for an L1 scope edit or a delegation); null when routing blocks it. */
  nextStage: ActivityStageCode | null;
}

const last = (xs: readonly string[]): string => xs[xs.length - 1] ?? "";

/** Routes an activity (§3.3 via routing.ts) and shapes the result into the approver fields and Routing_JSON. */
export function routeActivity(
  p: TradeActivity,
  data: ActivityRoutingData,
  asOf: IsoDateTime,
  opts: { trigger: RoutingTrigger; utilisationPct: number | null; preset?: ApprovalPresetKey }
): ActivityRoutingOutcome {
  const inputs = routingInputsFor(p, data, opts.utilisationPct);
  const result = routeItem(activityRoutingItem(p, inputs), withPreset(data, opts.preset), asOf);
  const levels: ActivityLevelSlot[] = APPROVAL_LEVELS.map((level) => {
    const lr = result.levels.find((l) => l.level === level);
    return {
      level,
      approverIds: lr?.status === "assigned" ? lr.approvers.map((a) => a.personId) : [],
      escalationIds: lr?.escalation?.approvers.map((a) => a.personId) ?? [],
      slaBreached: false,
      approvedById: null,
      approvedAt: null
    };
  });
  const clauses = result.levels
    .filter((l) => l.status === "assigned")
    .map((l) => `L${l.level} ${l.position === null ? l.label : positionLabel(l.position)}: ${l.approvers.map((a) => (a.coveringForName === null ? a.name : `${a.name} covering for ${a.coveringForName}`)).join(" or ")}`);
  const routing: ActivityRouting = {
    snapshot: result.snapshot,
    hash: result.hash,
    explanation: [...(result.funds.runs ? ["Funds review"] : []), ...clauses, ...(result.principal.runs ? ["Principal approval"] : [])].join("; "),
    levelNotes: APPROVAL_LEVELS.map((level) => last(result.levels.find((l) => l.level === level)?.explanation ?? [])),
    noMatchLevels: result.levels.filter((l) => l.status === "blocked" || (l.status === "skipped" && l.mode === "required")).map((l) => l.level),
    fundsReview: result.funds.runs,
    principalStep: result.principal.runs,
    inputs,
    routedAt: asOf,
    trigger: opts.trigger
  };
  const routed: TradeActivity = { ...p, tradeActivity: { ...p.tradeActivity, routing, levels, principalWorkspace: inputs.principalWorkspace } };
  const from: ActivityStageCode = opts.trigger === "principal_return" ? "ACT.PRINCIPAL_RET" : "ACT.REQ";
  const stays = opts.trigger === "l1_scope_edit" || opts.trigger === "delegation";
  return {
    result, routing, levels, principalWorkspace: inputs.principalWorkspace, blocked: result.blocked, blockReasons: result.blockReasons, warnings: result.warnings,
    nextStage: result.blocked ? null : stays ? p.tradeActivity.stageCode : stageAfter(routed, from)
  };
}

/** The trade-activity fields with a routing outcome written into them (the writer and the seed both use this). */
export function withRouting(ta: TradeActivityFields, outcome: ActivityRoutingOutcome): TradeActivityFields {
  return { ...ta, levels: outcome.levels, routing: outcome.routing, principalWorkspace: outcome.principalWorkspace };
}

// ── Re-verification at approval ────────────────────────────────────────────────────────────────────────────────

/**
 * ok: everything matches. drift: the directory now resolves differently, but the routing of record is intact and
 * stands (routing is frozen at submit). stale: the activity changed since it was routed (an L1 scope edit), so routing
 * must re-run. tampered: the hash, the approver fields or the directory behind a person do not hold. unrouted: no routing.
 */
export type RoutingVerdict = "ok" | "drift" | "stale" | "tampered" | "unrouted";

export interface RoutingVerification {
  verdict: RoutingVerdict;
  issues: string[];
  driftLevels: ApprovalLevel[];
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => [...a].sort().join() === [...b].sort().join();
const nameOf = (data: Pick<World, "people">, id: Id): string => data.people.find((x) => x.id === id)?.name ?? id;

/** Persons in Routing_JSON who no directory row (or delegation from a row's person) of the level's position backs. */
function unbackedPersons(ta: TradeActivityFields, data: ActivityRoutingData): string[] {
  const snapshot = ta.routing?.snapshot;
  if (snapshot === undefined) return [];
  const fallback = settingValue(data.policySettings, "routing.fallbackPosition");
  const issues: string[] = [];
  for (const l of snapshot.levels) {
    if (l.personIds.length === 0) continue;
    const position = levelStage(data.stageMap, snapshot.process, l.level)?.position ?? null;
    const rows = l.rowIds.map((id) => data.approverDirectory.find((r) => r.id === id)).filter((r) => r !== undefined && (r.position === position || r.position === fallback));
    for (const person of l.personIds) {
      const backed = rows.some((r) => r?.personId === person || data.delegations.some((d) => d.fromPersonId === r?.personId && d.toPersonId === person));
      if (!backed) issues.push(`Level ${l.level}: ${nameOf(data, person)} is not backed by the directory rows recorded for ${position === null ? "this level" : positionLabel(position)}.`);
    }
  }
  return issues;
}

/** What changed on the activity since it was routed (scope, type, co-funding, amount). */
export function changedSinceRouting(p: TradeActivity): string[] {
  const s = p.tradeActivity.routing?.snapshot;
  if (s === undefined) return [];
  const item = activityRoutingItem(p, p.tradeActivity.routing?.inputs ?? { utilisationPct: null, accountTier: null, principalWorkspace: true });
  const changed: string[] = [];
  const scope = DIRECTORY_SCOPE_KEYS.filter((k) => item.scope[k] !== s.scope[k]);
  if (scope.length > 0) changed.push(`scope (${scope.join(", ")})`);
  if (item.process !== s.process) changed.push("process");
  if (item.activityTypeId !== s.activityTypeId) changed.push("activity type");
  if (Math.round(item.cofundingPct * 100) !== Math.round(s.cofundingPct * 100)) changed.push("co-funding");
  if (Math.round(item.amount * 100) !== Math.round(s.amount * 100)) changed.push("amount");
  return changed;
}

/** The integrity check each approval runs before it may proceed (check-v2 #39: the hash alone proves nothing). */
export function verifyActivityRouting(p: TradeActivity, data: ActivityRoutingData): RoutingVerification {
  const ta = p.tradeActivity;
  const routing = ta.routing;
  if (routing === null) return { verdict: "unrouted", issues: ["The activity has not been routed."], driftLevels: [] };
  const fields = Object.fromEntries(ta.levels.map((l) => [l.level, l.approverIds])) as Partial<Record<ApprovalLevel, Id[]>>;
  const tampered = [
    ...verifyRouting(routing.snapshot, routing.hash, fields),
    ...ta.levels.filter((slot) => !sameSet(slot.escalationIds, routing.snapshot.levels.find((l) => l.level === slot.level)?.escalationPersonIds ?? [])).map((slot) => `Level ${slot.level} escalation differs from the routing record.`),
    ...unbackedPersons(ta, data)
  ];
  if (tampered.length > 0) return { verdict: "tampered", issues: tampered, driftLevels: [] };

  const changed = changedSinceRouting(p);
  if (changed.length > 0) return { verdict: "stale", issues: [`Changed since routing: ${changed.join(", ")}. Routing must run again.`], driftLevels: [] };

  const fresh = routeItem(activityRoutingItem(p, routing.inputs), withPreset(data, routing.snapshot.preset), routing.routedAt);
  const driftLevels = routingDrift(routing.snapshot, fresh);
  const issues = driftLevels.map((level) => {
    const now = fresh.levels.find((l) => l.level === level)?.approvers.map((a) => a.name) ?? [];
    return `Level ${level} would now resolve to ${now.length === 0 ? "nobody" : now.join(" and ")}: the directory changed since routing; the routing of record stands.`;
  });
  if (fresh.funds.runs !== routing.fundsReview) issues.push(`Funds review would now ${fresh.funds.runs ? "run" : "not run"}; the routing of record stands.`);
  if (fresh.principal.runs !== routing.principalStep) issues.push(`The principal step would now ${fresh.principal.runs ? "run" : "not run"}; the routing of record stands.`);
  return { verdict: issues.length > 0 ? "drift" : "ok", issues, driftLevels };
}

export interface ApprovalCheck {
  allowed: boolean;
  level: ApprovalLevel | null;
  overdue: boolean;
  /** Why the approval is refused (empty when allowed). */
  reasons: string[];
  /** Advisory notes shown with an allowed approval (directory drift). */
  notes: string[];
  verification: RoutingVerification;
  /** Raised to Admin when the routing record does not hold (notification rule "routing_tampered"). */
  anomaly: "routing_tampered" | null;
}

/**
 * May this person approve the activity's current level? The level must be the current stage, the routing must verify
 * (not tampered, not stale), the person must be a level approver (or its escalation on the overdue twin), and
 * segregation of duties holds on PG Person identity: not the initiator, not someone who approved another level.
 */
export function verifyApproval(p: TradeActivity, data: ActivityRoutingData, actorPersonId: Id): ApprovalCheck {
  const ta = p.tradeActivity;
  const at = levelOfStage(ta.stageCode);
  const verification = verifyActivityRouting(p, data);
  const reasons: string[] = [];
  if (at === null) reasons.push(`The activity is not at an approval level (${ta.stageCode}).`);
  if (verification.verdict === "tampered") reasons.push("The routing record does not hold; Admin has been alerted.", ...verification.issues);
  if (verification.verdict === "stale" || verification.verdict === "unrouted") reasons.push(...verification.issues);
  if (at !== null) {
    const slot = ta.levels[at.level - 1];
    const allowed = [...slot.approverIds, ...(at.overdue ? slot.escalationIds : [])];
    if (!allowed.includes(actorPersonId)) reasons.push(`${nameOf(data, actorPersonId)} is not ${at.overdue ? "an approver or the escalation" : "an approver"} of record for level ${at.level}.`);
    if (settingValue(data.policySettings, "routing.sod") !== "off") {
      if (actorPersonId === p.ownerId) reasons.push(`${nameOf(data, actorPersonId)} is the initiator.`);
      const other = ta.levels.find((l) => l.level !== at.level && l.approvedById === actorPersonId);
      if (other !== undefined) reasons.push(`${nameOf(data, actorPersonId)} already approved level ${other.level}.`);
    }
  }
  return {
    allowed: reasons.length === 0, level: at?.level ?? null, overdue: at?.overdue ?? false, reasons, notes: verification.verdict === "drift" ? verification.issues : [],
    verification, anomaly: verification.verdict === "tampered" ? "routing_tampered" : null
  };
}

// ── The Phase 2 graph ──────────────────────────────────────────────────────────────────────────────────────────

const levelRuns = (ta: TradeActivityFields, level: ApprovalLevel): boolean => ta.levels[level - 1]?.approverIds.length > 0;

/** After level `from` (0 = before level 1): the next level that runs, else principal approval, else approved (a retroactive item goes to finance review). */
function afterLevel(ta: TradeActivityFields, from: number): ActivityStageCode {
  const next = APPROVAL_LEVELS.find((l) => l > from && levelRuns(ta, l));
  if (next !== undefined) return LEVEL_STAGE_CODES[next].primary;
  if (ta.routing?.principalStep === true) return "ACT.PRINCIPAL";
  return ta.activityOrigin === "retroactive" ? "ACT.FIN" : "ACT.APPROVED";
}

/**
 * The stage the graph enters when the step at `from` completes its forward action (submit, approve, agree, accept,
 * confirm, resume). Conditions follow design §2.4: upload for bulk imports, the pre-plan checkpoint, funds review and
 * levels from the routing, principal approval, then the optional acceptance, readiness and hold before execution.
 * A deduction-linked activity jumps from approval to finance review. Returns null for stages Phase 2 does not drive.
 */
export function stageAfter(p: TradeActivity, from: ActivityStageCode): ActivityStageCode | null {
  const ta = p.tradeActivity;
  const afterPre = (): ActivityStageCode => (ta.routing?.fundsReview === true ? "ACT.FUNDS" : afterLevel(ta, 0));
  const afterUpload = (): ActivityStageCode => (ta.principalCheckpoint === "pre_plan" || ta.principalCheckpoint === "both" ? "ACT.PRE" : afterPre());
  const toExecution = (): ActivityStageCode => (ta.activityStatus === "on_hold_by_customer" ? "ACT.HOLD" : "ACT.EXEC");
  const afterAccept = (): ActivityStageCode => (ta.readinessRequired ? "ACT.READY" : toExecution());
  const lv = levelOfStage(from);
  if (lv !== null) return afterLevel(ta, lv.level);
  switch (from) {
    case "ACT.REQ":
      return ta.activityOrigin === "bulk_import" ? "ACT.UPLOAD" : afterUpload();
    case "ACT.UPLOAD":
      return afterUpload();
    case "ACT.PRE":
      return afterPre();
    case "ACT.FUNDS":
      return afterLevel(ta, 0);
    case "ACT.PRINCIPAL":
      return ta.activityOrigin === "retroactive" ? "ACT.FIN" : "ACT.APPROVED";
    // Routing re-runs on resubmit, then the full chain from level 1 (design §2.4).
    case "ACT.PRINCIPAL_RET":
      return afterLevel(ta, 0);
    case "ACT.APPROVED":
      return ta.deduction.claimSource === "deduction" ? "ACT.FIN" : ta.customerEngagement === "portal" ? "ACT.ACCEPT" : afterAccept();
    case "ACT.ACCEPT":
      return afterAccept();
    case "ACT.READY":
      return toExecution();
    case "ACT.HOLD":
    case "ACT.EXEC":
    case "ACT.EXEC_LATE":
      return from === "ACT.HOLD" ? "ACT.EXEC" : "ACT.FIN";
    default:
      return null;
  }
}

/** Where an approver may send the activity back from its current step (design §2.4 step table), only to steps it passed. */
export function sendBackTargets(p: TradeActivity, from: ActivityStageCode): ActivityStageCode[] {
  const ta = p.tradeActivity;
  const upload: ActivityStageCode[] = ta.activityOrigin === "bulk_import" ? ["ACT.UPLOAD"] : [];
  const lv = levelOfStage(from);
  if (lv !== null) {
    const earlier = APPROVAL_LEVELS.filter((l) => l < lv.level && levelRuns(ta, l)).map((l) => LEVEL_STAGE_CODES[l].primary);
    return [...earlier, "ACT.REQ", ...(lv.level === 4 ? [] : upload)];
  }
  if (from === "ACT.FUNDS" || from === "ACT.PRE") return ["ACT.REQ", ...upload];
  return [];
}

export interface ApprovalSla {
  level: ApprovalLevel;
  enteredAt: IsoDateTime;
  dueAt: IsoDateTime;
  overdue: boolean;
  /** Already in the overdue twin. */
  inTwin: boolean;
  /** The twin the Deadline Shepherd submits into (P4: SLA_Breached_Ln = Yes, then submit). */
  twin: ActivityStageCode;
}

/** The approval SLA of the current level (policy sla.approvalDays from the stage entry); null outside a level or without an entry time. */
export function approvalSla(p: TradeActivity, settings: readonly PolicySetting[], asOf: IsoDateTime): ApprovalSla | null {
  const ta = p.tradeActivity;
  const at = levelOfStage(ta.stageCode);
  if (at === null || ta.stageEnteredAt === null) return null;
  const enteredAt = ta.stageEnteredAt;
  const dueAt = addDays(enteredAt, settingValue(settings, "sla.approvalDays"));
  return { level: at.level, enteredAt, dueAt, overdue: at.overdue || Date.parse(asOf) > Date.parse(dueAt), inTwin: at.overdue, twin: LEVEL_STAGE_CODES[at.level].overdue };
}
