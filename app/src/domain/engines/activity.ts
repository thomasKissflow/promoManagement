// The trade activity backbone (rebase design v2 §2.4, Phase 2): routing at submit into the approver fields
// (Level_n_Approver / _Escalation, Routing_JSON, Routing_Hash), re-verification at every approval (P2's F1: the fields
// are editable at Start, so each approval checks the hash, the fields against Routing_JSON, the directory behind every
// person, the item against what was routed, and a fresh resolution), the Phase 2 graph (which stage a completed step
// leads to, send-back targets) and the approval SLA the Deadline Shepherd reads. Pure: asOf is passed in, no I/O.
import {
  APPROVAL_LEVELS, DIRECTORY_SCOPE_KEYS, LEVEL_STAGE_CODES, type ActivityLevelSlot, type ActivityRouting, type ActivityStageCode, type ApprovalLevel, type ApprovalPresetKey,
  type Delegation, type DirectoryRow, type Id, type IsoDateTime, type PolicySetting, type PositionKey, type Promotion, type RoutingInputs, type RoutingSnapshot, type RoutingTrigger,
  type TradeActivity, type TradeActivityFields, type World
} from "@/domain/types";
import { addDays } from "@/lib/time";
import { inWindow } from "./common";
import { approvalRuleMatches, levelStage, positionLabel, routeItem, routingDrift, routingHash, verifyRouting, type RoutingData, type RoutingItem, type RoutingResult } from "./routing";
import { settingValue } from "./settings";

/** What routing a trade activity reads: the configuration slices, the people, and the account and principal masters. */
export type ActivityRoutingData = RoutingData & Pick<World, "retailPartners" | "principals">;

export const isTradeActivity = (p: Promotion): p is TradeActivity => p.tradeActivity !== undefined;

/**
 * Retired, not withdrawn (D41): the services end a pre-approval activity through Withdraw (Reject is visible only at
 * ACT.CANCELLED until Phase 4), so a retired activity is Withdrawn in Kissflow like a real withdraw; the "[RETIRED]"
 * cancellation reason tells it apart. Metrics already leave withdrawn items out; lists label and filter retired ones.
 */
export const isRetiredActivity = (p: Promotion): boolean =>
  p.tradeActivity !== undefined && p.tradeActivity.stageCode === "ACT.CANCELLED" && (p.tradeActivity.cancellation.cancellationReason ?? "").startsWith("[RETIRED]");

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
  opts: { trigger: RoutingTrigger; utilisationPct: number | null; preset?: ApprovalPresetKey; forceFundsReview?: boolean }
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
  // Stricter than the rules, never looser, and inside the hash: a principal return keeps the principal step (the
  // principal who disputed closes the loop, TRADE-ACTIVITY.md goto), and the legacy submit always has funds review (D40).
  const fundsReview = result.funds.runs || opts.forceFundsReview === true;
  const principalStep = result.principal.runs || opts.trigger === "principal_return";
  const snapshot: RoutingSnapshot = { ...result.snapshot, fundsReview, principalStep };
  const clauses = result.levels
    .filter((l) => l.status === "assigned")
    .map((l) => `L${l.level} ${l.position === null ? l.label : positionLabel(l.position)}: ${l.approvers.map((a) => (a.coveringForName === null ? a.name : `${a.name} covering for ${a.coveringForName}`)).join(" or ")}`);
  const routing: ActivityRouting = {
    snapshot,
    hash: routingHash(snapshot),
    explanation: [...(fundsReview ? ["Funds review"] : []), ...clauses, ...(principalStep ? ["Principal approval"] : [])].join("; "),
    levelNotes: APPROVAL_LEVELS.map((level) => last(result.levels.find((l) => l.level === level)?.explanation ?? [])),
    noMatchLevels: result.levels.filter((l) => l.status === "blocked" || (l.status === "skipped" && l.mode === "required")).map((l) => l.level),
    fundsReview,
    principalStep,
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
 * ok: everything matches. drift: a recorded directory row, delegation or rule changed since routing (or a routing
 * configuration change is on the activity log since then), so a fresh resolution differs; the routing of record is
 * intact and stands (routing is frozen at submit). stale: the activity changed since it was routed (an L1 scope edit),
 * so routing must re-run. tampered: the record does not hold (hash, approver fields, step flags, the directory rows and
 * delegations behind every person, the rules recorded), or it differs from what the rules and directory in force on
 * the routing day give while nothing recorded has changed. unrouted: no routing.
 */
export type RoutingVerdict = "ok" | "drift" | "stale" | "tampered" | "unrouted";

export interface RoutingVerification {
  verdict: RoutingVerdict;
  issues: string[];
  driftLevels: ApprovalLevel[];
}

/** What re-verification reads: the routing data, and the activity log when there is one (configuration changes are logged there). */
export type ActivityVerifyData = ActivityRoutingData & Partial<Pick<World, "activity">>;

const sameSet = (a: readonly string[], b: readonly string[]): boolean => [...a].sort().join() === [...b].sort().join();
const nameOf = (data: Pick<World, "people">, id: Id): string => data.people.find((x) => x.id === id)?.name ?? id;
const namesOf = (data: Pick<World, "people">, ids: readonly Id[]): string => (ids.length === 0 ? "nobody" : ids.map((x) => nameOf(data, x)).join(" and "));
const FAR_FUTURE = "9999-12-31T00:00:00+04:00";
const inForce = (asOf: IsoDateTime, from: IsoDateTime, to: IsoDateTime | null): boolean => inWindow(asOf, from, to ?? FAR_FUTURE);
const dayOf = (iso: string): string => iso.slice(0, 10);
/** The configuration record kinds routing reads; a logged change to any of them since routing explains a fresh resolution that differs. */
const ROUTING_CONFIG_KINDS = new Set<string>(["approvalRule", "directoryRow", "delegation", "stageMapRow", "policySetting", "salesUnit"]);

/** A delegation that stood in on asOf for this position and unit (its filters, its dates, not cancelled before then). */
function delegationOn(d: Delegation, asOf: IsoDateTime, position: PositionKey | null, salesUnitId: Id | null): boolean {
  if (d.position !== null && position !== null && d.position !== position) return false;
  if (d.salesUnitId !== null && d.salesUnitId !== salesUnitId) return false;
  if (!inForce(asOf, d.startDate, d.endDate)) return false;
  return d.status !== "cancelled" || (d.revertedOn !== null && Date.parse(d.revertedOn) > Date.parse(asOf));
}

interface RecordCheck {
  /** The record does not hold. */
  tampered: string[];
  /** Recorded rows or delegations that changed since routing (evidence that a fresh resolution may differ). */
  changed: string[];
}

/**
 * The directory behind every person in Routing_JSON: each recorded row must exist, be of the level's position (or the
 * fallback position), primary, for this process, cover the routed scope on every non-blank column, and have been in
 * force on the routing day; each person must be a row's person, or reached from one through delegations that stood in
 * on that day. Rows are never deleted (retired), so a missing row is tampering.
 */
function checkRecordedRows(ta: TradeActivityFields, data: ActivityVerifyData): RecordCheck {
  const routing = ta.routing;
  const out: RecordCheck = { tampered: [], changed: [] };
  if (routing === null) return out;
  const { snapshot, routedAt } = routing;
  const fallback = settingValue(data.policySettings, "routing.fallbackPosition");
  const scopeKind = snapshot.process === "agreement" ? "agreement" : "activity";
  for (const l of snapshot.levels) {
    if (l.personIds.length === 0) continue;
    const position = levelStage(data.stageMap, snapshot.process, l.level)?.position ?? null;
    const label = position === null ? "this level" : positionLabel(position);
    const rows: DirectoryRow[] = [];
    /** Persons whose own recorded row failed a check above (one issue each is enough). */
    const flagged = new Set<Id>();
    for (const rowId of l.rowIds) {
      const r = data.approverDirectory.find((x) => x.id === rowId);
      if (r === undefined) {
        out.tampered.push(`Level ${l.level}: the directory row ${rowId} in the routing record does not exist.`);
        continue;
      }
      if (r.position !== position && r.position !== fallback) continue;
      const otherScope = DIRECTORY_SCOPE_KEYS.filter((k) => r[k] !== null && r[k] !== snapshot.scope[k]);
      if (otherScope.length > 0) {
        out.tampered.push(`Level ${l.level}: ${r.key} covers another scope than the activity (${otherScope.join(", ")}).`);
        flagged.add(r.personId);
        continue;
      }
      if (r.roleType !== "primary" || (r.processScope !== "all" && r.processScope !== scopeKind)) {
        out.tampered.push(`Level ${l.level}: ${r.key} is not a primary ${scopeKind} row.`);
        flagged.add(r.personId);
        continue;
      }
      const person = data.people.find((x) => x.id === r.personId);
      const ended = r.effectiveTo !== null && Date.parse(r.effectiveTo) + 86_400_000 <= Date.parse(routedAt);
      if (Date.parse(r.effectiveFrom) > Date.parse(routedAt) || ended) {
        out.tampered.push(`Level ${l.level}: ${r.key} was not in force on ${dayOf(routedAt)}.`);
        flagged.add(r.personId);
        continue;
      }
      if (r.status !== "active") out.changed.push(`${r.key} is retired`);
      else if ((person?.status ?? "active") !== "active") out.changed.push(`${person?.name ?? r.personId} is no longer active`);
      rows.push(r);
    }
    for (const personId of l.personIds) {
      if (rows.some((r) => r.personId === personId) || flagged.has(personId)) continue;
      // Reach the person from a row's person through delegations (up to 5 hops, as routing follows them).
      let frontier = rows.map((r) => r.personId);
      const seen = new Set(frontier);
      let via: Delegation | null = null;
      let standing = false;
      for (let hop = 0; hop < 5 && frontier.length > 0 && via === null; hop++) {
        const next: Id[] = [];
        for (const from of frontier)
          for (const d of data.delegations.filter((x) => x.fromPersonId === from && delegationOn(x, routedAt, position, snapshot.scope.salesUnitId))) {
            if (d.toPersonId === personId) {
              via = d;
              standing = d.status === "planned" || d.status === "active";
            } else if (!seen.has(d.toPersonId)) {
              seen.add(d.toPersonId);
              next.push(d.toPersonId);
            }
          }
        frontier = next;
      }
      if (via === null) {
        const anyCover = rows.some((r) => data.delegations.some((d) => d.fromPersonId === r.personId && d.toPersonId === personId));
        out.tampered.push(
          anyCover
            ? `Level ${l.level}: the cover that would put ${nameOf(data, personId)} in for ${label} did not stand on ${dayOf(routedAt)}.`
            : `Level ${l.level}: ${nameOf(data, personId)} is not backed by the directory rows recorded for ${label}.`
        );
      } else if (!standing) out.changed.push(`the cover for ${nameOf(data, personId)} has ended`);
    }
  }
  return out;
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

const sameInputs = (a: RoutingInputs | undefined, b: RoutingInputs): boolean =>
  a !== undefined && (a.utilisationPct ?? null) === (b.utilisationPct ?? null) && (a.accountTier ?? null) === (b.accountTier ?? null) && a.principalWorkspace === b.principalWorkspace;

/** The integrity check each approval runs before it may proceed (check-v2 #39: the hash alone proves nothing). */
export function verifyActivityRouting(p: TradeActivity, data: ActivityVerifyData): RoutingVerification {
  const ta = p.tradeActivity;
  const routing = ta.routing;
  if (routing === null) return { verdict: "unrouted", issues: ["The activity has not been routed."], driftLevels: [] };
  const s = routing.snapshot;
  const fields = Object.fromEntries(ta.levels.map((l) => [l.level, l.approverIds])) as Partial<Record<ApprovalLevel, Id[]>>;
  const rows = checkRecordedRows(ta, data);
  const tampered = [
    ...verifyRouting(s, routing.hash, fields),
    ...ta.levels.filter((slot) => !sameSet(slot.escalationIds, s.levels.find((l) => l.level === slot.level)?.escalationPersonIds ?? [])).map((slot) => `Level ${slot.level} escalation differs from the routing record.`),
    ...(s.fundsReview === routing.fundsReview ? [] : ["Funds_Review_Required differs from the routing record."]),
    ...(s.principalStep === routing.principalStep ? [] : ["Principal_Approval_Required differs from the routing record."]),
    ...(sameInputs(s.inputs, routing.inputs) ? [] : ["The routing inputs differ from the routing record."]),
    ...rows.tampered
  ];
  if (tampered.length > 0) return { verdict: "tampered", issues: tampered, driftLevels: [] };

  const changed = changedSinceRouting(p);
  if (changed.length > 0) return { verdict: "stale", issues: [`Changed since routing: ${changed.join(", ")}. Routing must run again.`], driftLevels: [] };

  // Replay the routing day: the same item, inputs and preset, the configuration as it stands now.
  const item = activityRoutingItem(p, s.inputs);
  const preset = withPreset(data, s.preset);
  const logged = (data.activity ?? []).some((a) => ROUTING_CONFIG_KINDS.has(a.recordRef.kind) && Date.parse(a.at) >= Date.parse(routing.routedAt));
  const changedRules: string[] = [];
  for (const id of s.ruleIds) {
    const r = data.approvalRules.find((x) => x.id === id);
    if (r === undefined) tampered.push(`The rule ${id} in the routing record does not exist.`);
    else if (r.preset !== s.preset || r.process !== s.process) tampered.push(`The rule ${r.name} in the routing record belongs to another preset or process.`);
    else if (!approvalRuleMatches(r, item, s.preset, routing.routedAt)) {
      // A rule retired or edited since routing explains the difference; one that never applied to this activity does not.
      if (logged || (r.status !== "active" && (r.effectiveTo === null || Date.parse(r.effectiveTo) + 86_400_000 > Date.parse(routing.routedAt)))) changedRules.push(`${r.name} changed`);
      else tampered.push(`The rule ${r.name} in the routing record did not apply to this activity on ${dayOf(routing.routedAt)}.`);
    }
  }
  if (tampered.length > 0) return { verdict: "tampered", issues: tampered, driftLevels: [] };

  const evidence = logged || rows.changed.length > 0 || changedRules.length > 0;
  const fresh = routeItem(item, preset, routing.routedAt);
  const driftLevels = routingDrift(s, fresh);
  const issues: string[] = [];
  const unexplained: string[] = [];
  const day = dayOf(routing.routedAt);
  for (const level of driftLevels) {
    const now = fresh.levels.find((l) => l.level === level)?.approvers.map((a) => a.personId) ?? [];
    const recorded = s.levels.find((l) => l.level === level)?.personIds ?? [];
    if (evidence) issues.push(`Level ${level} would now resolve to ${namesOf(data, now)}: the directory changed since routing; the routing of record stands.`);
    else unexplained.push(`Level ${level}: the routing record names ${namesOf(data, recorded)}, but the rules and directory in force on ${day} give ${namesOf(data, now)}, and nothing recorded has changed since.`);
  }
  for (const l of fresh.levels) {
    const recorded = s.levels.find((x) => x.level === l.level);
    const now = l.escalation?.approvers.map((a) => a.personId) ?? [];
    if (recorded !== undefined && !driftLevels.includes(l.level) && !sameSet(recorded.escalationPersonIds, now) && !evidence)
      unexplained.push(`Level ${l.level}: the escalation in the routing record (${namesOf(data, recorded.escalationPersonIds)}) is not what the directory in force on ${day} gives (${namesOf(data, now)}).`);
  }
  const missingRules = fresh.plan.matchedRuleIds.filter((id) => !s.ruleIds.includes(id));
  if (missingRules.length > 0 && !evidence) unexplained.push(`The routing record leaves out ${missingRules.map((id) => data.approvalRules.find((r) => r.id === id)?.name ?? id).join(", ")}, which applied on ${day}.`);
  // The record may be stricter than the rules (a principal return, the legacy funds step), never looser.
  if (fresh.funds.runs && !s.fundsReview) (evidence ? issues : unexplained).push(evidence ? "Funds review would now run; the routing of record stands." : `Funds review is off in the routing record, but the rules in force on ${day} require it.`);
  if (fresh.principal.runs && !s.principalStep) (evidence ? issues : unexplained).push(evidence ? "The principal step would now run; the routing of record stands." : `The principal step is off in the routing record, but the rules in force on ${day} require it.`);
  if (unexplained.length > 0) return { verdict: "tampered", issues: unexplained, driftLevels: [] };
  return { verdict: issues.length > 0 ? "drift" : "ok", issues, driftLevels };
}

/**
 * The check on leaving a step the levels do not cover (funds review, the principal, Approved): the routing of record
 * must hold, so Funds_Review_Required or Principal_Approval_Required switched off in the native form, or a level
 * dropped, is caught before the activity moves on. Null when it holds (drift and stale are the levels' concern).
 */
export function routingRefusal(p: TradeActivity, data: ActivityVerifyData): RoutingVerification | null {
  if (p.tradeActivity.routing === null) return null;
  const v = verifyActivityRouting(p, data);
  return v.verdict === "tampered" ? v : null;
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
export function verifyApproval(p: TradeActivity, data: ActivityVerifyData, actorPersonId: Id): ApprovalCheck {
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
