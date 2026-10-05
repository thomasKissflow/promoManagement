// Approval routing (design v2 §3.2–3.3). approvalLevels() decides which levels run: every active matching rule of
// the active preset applies and the strictest mode wins (Required > If found > Off). resolveApprovers() decides who:
// candidates by scope (blank = All), highest specificity, then lowest Priority, ties joint; delegation; segregation of
// duties on PG Person identity (never the Kissflow user, D36); then routing.noMatch (Block / Fallback / Skip) and the
// escalation fallback chain. routeItem() runs both for an item, with an explanation and a stable hash.
// Pure: no clock (asOf is passed in), no I/O. authority.ts keeps serving the legacy screens until Phase 2 replaces it.
import {
  APPROVAL_LEVELS, DIRECTORY_SCOPE_KEYS, POSITIONS, type Aed, type ApprovalLevel, type ApprovalPresetKey, type ApprovalRule, type ConfigWorld, type DirectoryRoleType,
  type DirectoryRow, type DirectoryScope, type FundsMode, type Id, type IsoDateTime, type LevelMode, type LevelStatus, type PartnerTier, type Person, type PositionKey, type PrincipalMode,
  type RoutingSnapshot, type RuleProcess, type SodMode, type StageMapRow, type World
} from "@/domain/types";
import { inWindow } from "./common";
import { settingValue } from "./settings";

/** What routing needs to know about an item (a trade activity, agreement, re-approval or retroactive activity). */
export interface RoutingItem {
  id: Id;
  process: RuleProcess;
  /** PG Person id of the initiator. */
  initiatorId: Id;
  scope: DirectoryScope;
  activityTypeId: Id | null;
  accountTier: PartnerTier | null;
  /** Principal co-funding, 0–100. */
  cofundingPct: number;
  amount: Aed;
  /** % of the envelope used after this plan; null when there is no envelope. */
  utilisationPct: number | null;
  principalWorkspace: boolean;
  /** Re-approval: who approved each level before (approvers of record). */
  approversOfRecord?: Partial<Record<ApprovalLevel, Id[]>>;
}

export type RoutingData = Pick<ConfigWorld, "approvalRules" | "approverDirectory" | "delegations" | "stageMap" | "policySettings" | "salesUnits"> & Pick<World, "people">;

const MODE_RANK: Record<LevelMode, number> = { off: 0, if_found: 1, required: 2 };
const PRINCIPAL_RANK: Record<PrincipalMode, number> = { off: 0, if_cofunding_and_workspace: 1, if_workspace: 2, always: 3 };
const POSITION_LABEL: Record<PositionKey, string> = Object.fromEntries(POSITIONS.map((p) => [p.key, p.label])) as Record<PositionKey, string>;
const FAR_FUTURE = "9999-12-31T00:00:00+04:00";

export const positionLabel = (p: PositionKey): string => POSITION_LABEL[p];

/** Which stage map and directory scope a rule process reads: re-approval and retroactive items are activities. */
const stageProcess = (p: RuleProcess): "activity" | "agreement" => (p === "agreement" ? "agreement" : "activity");

const effective = (asOf: IsoDateTime, from: IsoDateTime, to: IsoDateTime | null): boolean => inWindow(asOf, from, to ?? FAR_FUTURE);

const inRange = (x: number, min: number | null, max: number | null): boolean => (min === null || x >= min) && (max === null || x <= max);

/** True when an approval rule applies to the item under the given preset on asOf. */
export function approvalRuleMatches(r: ApprovalRule, item: RoutingItem, preset: ApprovalPresetKey, asOf: IsoDateTime): boolean {
  if (r.status !== "active" || r.preset !== preset || r.process !== item.process || !effective(asOf, r.effectiveFrom, r.effectiveTo)) return false;
  // Co-funding is compared at 2 decimals, the precision rules are written in: "≠ 100" is stored as 0–99.99, so 99.995
  // must not fall between that rule and "= 100" and silently match neither.
  const cofunding = Math.round(item.cofundingPct * 100) / 100;
  if (!inRange(cofunding, r.cofundingMin, r.cofundingMax) || !inRange(item.amount, r.amountMin, r.amountMax)) return false;
  if (r.principalWorkspace !== "any" && (r.principalWorkspace === "yes") !== item.principalWorkspace) return false;
  if (r.utilisationMin !== null && (item.utilisationPct === null || item.utilisationPct < r.utilisationMin)) return false;
  if (r.activityTypeId !== null && r.activityTypeId !== item.activityTypeId) return false;
  if (r.customerGroup !== null && r.customerGroup !== item.scope.customerGroup) return false;
  return r.accountTier === null || r.accountTier === item.accountTier;
}

/** The stage row of a level (never its overdue twin). */
export function levelStage(stageMap: readonly StageMapRow[], process: RuleProcess, level: ApprovalLevel): StageMapRow | undefined {
  const sp = stageProcess(process);
  return stageMap.find((s) => s.status === "active" && s.process === sp && s.approvalLevel === level && s.overdueTwinOf === null);
}

/** Levels the process has a position for (activity 1–4, agreement 1–2 by default). */
export function processLevels(stageMap: readonly StageMapRow[], process: RuleProcess): ApprovalLevel[] {
  return APPROVAL_LEVELS.filter((l) => levelStage(stageMap, process, l)?.position != null);
}

export interface LevelPlanEntry {
  level: ApprovalLevel;
  mode: LevelMode;
  /** The rules that set the winning mode (empty when the level is off). */
  ruleIds: Id[];
}

export interface LevelPlan {
  preset: ApprovalPresetKey;
  process: RuleProcess;
  matchedRuleIds: Id[];
  /** No active rule matched: every level of the process is required (fail safe). */
  noRuleMatched: boolean;
  levels: LevelPlanEntry[];
  funds: { mode: FundsMode; ruleIds: Id[] };
  principal: { mode: PrincipalMode; runs: boolean; ruleIds: Id[] };
  explanation: string[];
}

const principalRuns = (mode: PrincipalMode, item: RoutingItem): boolean =>
  mode === "always" || (mode === "if_workspace" && item.principalWorkspace) || (mode === "if_cofunding_and_workspace" && item.cofundingPct > 0 && item.principalWorkspace);

/** Which levels run, funds review and the principal step: every matching rule applies; the strictest mode wins. */
export function approvalLevels(rules: readonly ApprovalRule[], item: RoutingItem, opts: { preset: ApprovalPresetKey; asOf: IsoDateTime; stageMap?: readonly StageMapRow[] }): LevelPlan {
  const matched = rules.filter((r) => approvalRuleMatches(r, item, opts.preset, opts.asOf)).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const explanation: string[] = [];
  if (matched.length === 0) {
    const levels = opts.stageMap === undefined ? (item.process === "agreement" ? ([1, 2] as ApprovalLevel[]) : [...APPROVAL_LEVELS]) : processLevels(opts.stageMap, item.process);
    explanation.push(`No active ${opts.preset} rule matches this ${item.process}: every level is required (fail safe).`);
    return {
      preset: opts.preset, process: item.process, matchedRuleIds: [], noRuleMatched: true,
      levels: APPROVAL_LEVELS.map((level) => ({ level, mode: levels.includes(level) ? "required" : "off", ruleIds: [] })),
      funds: { mode: "off", ruleIds: [] }, principal: { mode: "if_cofunding_and_workspace", runs: principalRuns("if_cofunding_and_workspace", item), ruleIds: [] }, explanation
    };
  }
  const levels = APPROVAL_LEVELS.map((level): LevelPlanEntry => {
    const mode = matched.reduce<LevelMode>((m, r) => (MODE_RANK[r.levelModes[level - 1]] > MODE_RANK[m] ? r.levelModes[level - 1] : m), "off");
    return { level, mode, ruleIds: mode === "off" ? [] : matched.filter((r) => r.levelModes[level - 1] === mode).map((r) => r.id) };
  });
  const fundsMode: FundsMode = matched.some((r) => r.fundsMode === "required") ? "required" : "off";
  const pMode = matched.reduce<PrincipalMode>((m, r) => (PRINCIPAL_RANK[r.principalMode] > PRINCIPAL_RANK[m] ? r.principalMode : m), "off");
  explanation.push(`${matched.length} ${opts.preset} rule${matched.length === 1 ? " matches" : "s match"}: ${matched.map((r) => r.name).join("; ")}.`);
  return {
    preset: opts.preset, process: item.process, matchedRuleIds: matched.map((r) => r.id), noRuleMatched: false, levels,
    funds: { mode: fundsMode, ruleIds: matched.filter((r) => r.fundsMode === "required").map((r) => r.id) },
    principal: { mode: pMode, runs: principalRuns(pMode, item), ruleIds: pMode === "off" ? [] : matched.filter((r) => r.principalMode === pMode).map((r) => r.id) },
    explanation
  };
}

export interface RoutedApprover {
  personId: Id;
  name: string;
  /** The Kissflow user behind the person; null in the one-account demo (identity maps it at runtime). */
  kissflowUserId: string | null;
  /** The directory row that produced this approver; null for approvers of record. */
  rowId: Id | null;
  /** Set when a delegate stands in: the absent person. */
  coveringForId: Id | null;
  coveringForName: string | null;
}

/** Someone already holding a level on this item. */
export interface LevelHolder {
  personId: Id;
  level: ApprovalLevel;
}

export interface ResolveRequest {
  item: RoutingItem;
  /** The level being resolved (for position lookup and explanations). */
  level: ApprovalLevel;
  roleType: DirectoryRoleType;
  asOf: IsoDateTime;
  /** Segregation of duties: people already holding another level on this item. */
  holders?: readonly LevelHolder[];
  /** Resolve this position instead of the level's own (fallback position). */
  position?: PositionKey;
  /** People excluded whatever routing.sod says (an escalation never goes back to the level's own approver). */
  exclude?: ReadonlyArray<{ personId: Id; reason: string }>;
}

/** A candidate dropped by segregation of duties or an explicit exclusion. */
export interface RemovedCandidate {
  personId: Id;
  rowId: Id;
  reason: string;
}

export interface Resolution {
  found: boolean;
  position: PositionKey | null;
  approvers: RoutedApprover[];
  rowIds: Id[];
  specificity: number | null;
  priority: number | null;
  /** Candidates existed but segregation of duties removed every one. */
  sodExhausted: boolean;
  removed: RemovedCandidate[];
  /** Rows ignored because their person is inactive or has left. */
  ignored: Array<{ rowId: Id; personId: Id; why: "has left" | "is inactive" }>;
  explanation: string[];
}

const personIsActive = (p: Person | undefined): p is Person => p !== undefined && (p.status ?? "active") === "active";
const specificity = (r: DirectoryScope): number => DIRECTORY_SCOPE_KEYS.filter((k) => r[k] !== null).length;
const scopeMatches = (r: DirectoryScope, s: DirectoryScope): boolean => DIRECTORY_SCOPE_KEYS.every((k) => r[k] === null || r[k] === s[k]);
const directoryScopeOf = (p: RuleProcess): "activity" | "agreement" => stageProcess(p);

/** Follows active delegations (cover or handover not yet applied) for the person, position and unit on asOf. */
function delegateOf(personId: Id, position: PositionKey, item: RoutingItem, asOf: IsoDateTime, data: Pick<RoutingData, "delegations" | "people">): { personId: Id; via: Id[] } {
  const via: Id[] = [];
  let current = personId;
  for (let hop = 0; hop < 5; hop++) {
    const d = data.delegations
      .filter((x) => x.fromPersonId === current && (x.status === "planned" || x.status === "active") && (x.position === null || x.position === position))
      .filter((x) => (x.salesUnitId === null || x.salesUnitId === item.scope.salesUnitId) && effective(asOf, x.startDate, x.endDate))
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))[0];
    if (d === undefined || d.toPersonId === personId || via.includes(d.toPersonId) || !personIsActive(data.people.find((p) => p.id === d.toPersonId))) break;
    via.push(current);
    current = d.toPersonId;
  }
  return { personId: current, via };
}

const nameOf = (people: readonly Person[], id: Id): string => people.find((p) => p.id === id)?.name ?? id;

function approverOf(people: readonly Person[], personId: Id, rowId: Id | null, coveringForId: Id | null): RoutedApprover {
  const p = people.find((x) => x.id === personId);
  return { personId, name: p?.name ?? personId, kissflowUserId: p?.kissflowUserId ?? null, rowId, coveringForId, coveringForName: coveringForId === null ? null : nameOf(people, coveringForId) };
}

/** Steps 1–5 of §3.3: candidates, specificity, Priority (ties joint), delegation, segregation of duties. */
export function resolveApprovers(req: ResolveRequest, data: RoutingData): Resolution {
  const { item, roleType, asOf } = req;
  const position = req.position ?? levelStage(data.stageMap, item.process, req.level)?.position ?? null;
  const explanation: string[] = [];
  const empty = (why: string): Resolution => ({ found: false, position, approvers: [], rowIds: [], specificity: null, priority: null, sodExhausted: false, removed: [], ignored: [], explanation: [why] });
  if (position === null) return empty(`Level ${req.level} has no position in the stage map.`);

  const sod: SodMode = settingValue(data.policySettings, "routing.sod");
  const scopeKind = directoryScopeOf(item.process);
  const matching = data.approverDirectory.filter(
    (r) => r.status === "active" && r.position === position && r.roleType === roleType && (r.processScope === "all" || r.processScope === scopeKind) && effective(asOf, r.effectiveFrom, r.effectiveTo) && scopeMatches(r, item.scope)
  );
  const ignoredRows = matching.filter((r) => !personIsActive(data.people.find((p) => p.id === r.personId)));
  const ignored = ignoredRows.map((r) => ({ rowId: r.id, personId: r.personId, why: data.people.find((p) => p.id === r.personId)?.status === "left" ? ("has left" as const) : ("is inactive" as const) }));
  ignoredRows.forEach((r, i) => explanation.push(`${r.key} ignored: ${nameOf(data.people, r.personId)} ${ignored[i].why}.`));
  const candidates = matching.filter((r) => !ignoredRows.includes(r));

  // Tiers: highest specificity first, then lowest Priority; rows still tied are joint.
  const tiers = new Map<string, DirectoryRow[]>();
  for (const r of [...candidates].sort((a, b) => specificity(b) - specificity(a) || a.priority - b.priority || a.key.localeCompare(b.key))) {
    const k = `${specificity(r)}/${r.priority}`;
    tiers.set(k, [...(tiers.get(k) ?? []), r]);
  }

  const holders = req.holders ?? [];
  const blocked = (personId: Id): string | null => {
    const forced = req.exclude?.find((x) => x.personId === personId);
    if (forced !== undefined) return forced.reason;
    if (sod === "off") return null;
    if (personId === item.initiatorId) return "is the initiator";
    const h = holders.find((x) => x.personId === personId);
    return h === undefined ? null : `already approves at level ${h.level}`;
  };

  const removed: RemovedCandidate[] = [];
  for (const tier of tiers.values()) {
    const approvers: RoutedApprover[] = [];
    for (const r of tier) {
      const d = delegateOf(r.personId, position, item, asOf, data);
      const coveringFor = d.via.length > 0 ? r.personId : null;
      const why = blocked(d.personId);
      if (why !== null) {
        removed.push({ personId: d.personId, rowId: r.id, reason: why });
        explanation.push(`${nameOf(data.people, d.personId)} (${r.key}) skipped: ${why}.`);
        continue;
      }
      if (approvers.some((a) => a.personId === d.personId)) continue;
      approvers.push(approverOf(data.people, d.personId, r.id, coveringFor));
      if (coveringFor !== null) explanation.push(`${nameOf(data.people, d.personId)} covering for ${nameOf(data.people, coveringFor)}.`);
    }
    if (approvers.length > 0) {
      const first = tier[0];
      return {
        found: true, position, approvers, rowIds: approvers.map((a) => a.rowId as Id), specificity: specificity(first), priority: first.priority,
        sodExhausted: false, removed, ignored, explanation
      };
    }
  }
  return { found: false, position, approvers: [], rowIds: [], specificity: null, priority: null, sodExhausted: candidates.length > 0, removed, ignored, explanation };
}

/** The snapshot and level status types live in domain/types (the trade activity stores the snapshot as Routing_JSON). */
export type { LevelStatus, RoutingSnapshot };

export interface EscalationRouting {
  source: "directory" | "next_level" | "fallback_position" | "admin" | "none";
  approvers: RoutedApprover[];
  rowIds: Id[];
  explanation: string[];
}

export interface LevelRouting {
  level: ApprovalLevel;
  mode: LevelMode;
  stageCode: string | null;
  /** The stage map label (relabels show here). */
  label: string;
  position: PositionKey | null;
  status: LevelStatus;
  source: "directory" | "fallback_position" | "approvers_of_record" | null;
  approvers: RoutedApprover[];
  rowIds: Id[];
  escalation: EscalationRouting | null;
  explanation: string[];
  /** Candidates segregation of duties removed at this level (the bounce check names them). */
  sodRemoved: RemovedCandidate[];
  /** Candidates existed, but segregation of duties removed every one (the level is blocked or skipped for that reason). */
  sodExhausted: boolean;
}

function unitName(data: RoutingData, item: RoutingItem): string {
  return data.salesUnits.find((u) => u.id === item.scope.salesUnitId)?.name ?? "this scope";
}

/** Why a required level found nobody, in the words the coverage report and the bounce check show. */
export function gapReason(position: PositionKey, unit: string, r: Resolution, people: readonly Person[]): string {
  const head = `${positionLabel(position)} for ${unit}`;
  if (r.sodExhausted) {
    const persons = [...new Set(r.removed.map((x) => x.personId))];
    return persons.length === 1 ? `${head}: the only candidate, ${nameOf(people, persons[0])}, ${r.removed[0].reason}` : `${head}: every candidate is the initiator or already approves at another level`;
  }
  if (r.ignored.length > 0) return `${head}: ${r.ignored.map((x) => `${nameOf(people, x.personId)} ${x.why}`).join("; ")}, and nobody else matches`;
  return `${head}: no directory row matches`;
}

function describe(approvers: readonly RoutedApprover[]): string {
  const names = approvers.map((a) => (a.coveringForName === null ? a.name : `${a.name} covering for ${a.coveringForName}`));
  return names.length === 1 ? names[0] : `${names.join(" and ")} jointly (any one may approve)`;
}

/** One level: off, approvers of record (re-approval), or the directory with If found / Required → routing.noMatch. */
export function resolveLevel(item: RoutingItem, entry: LevelPlanEntry, holders: readonly LevelHolder[], data: RoutingData, asOf: IsoDateTime): LevelRouting {
  const stage = levelStage(data.stageMap, item.process, entry.level);
  const position = stage?.position ?? null;
  const base = { level: entry.level, mode: entry.mode, stageCode: stage?.stageCode ?? null, label: stage?.label ?? `Level ${entry.level}`, position, escalation: null, sodRemoved: [] as RemovedCandidate[], sodExhausted: false };
  const head = `Level ${entry.level}${position === null ? "" : ` · ${positionLabel(position)}`}`;
  if (entry.mode === "off") return { ...base, status: "off", source: null, approvers: [], rowIds: [], explanation: [`${head}: off under the rules.`] };

  if (item.process === "reapproval") {
    const ids = item.approversOfRecord?.[entry.level] ?? [];
    if (ids.length > 0) {
      const approvers = ids.map((id) => approverOf(data.people, id, null, null));
      return { ...base, status: "assigned", source: "approvers_of_record", approvers, rowIds: [], explanation: [`${head}: ${describe(approvers)} (approver of record).`] };
    }
    if (entry.mode === "if_found") return { ...base, status: "skipped", source: null, approvers: [], rowIds: [], explanation: [`${head}: no approver of record; skipped.`] };
  }

  const r = item.process === "reapproval" ? null : resolveApprovers({ item, level: entry.level, roleType: "primary", asOf, holders }, data);
  if (r !== null) Object.assign(base, { sodRemoved: r.removed, sodExhausted: r.sodExhausted });
  if (r?.found === true) {
    const rows = r.rowIds.map((id) => data.approverDirectory.find((x) => x.id === id)?.key ?? id).join(", ");
    const how = `${rows}, ${r.specificity === 0 ? "catch-all" : `${r.specificity} scope match${r.specificity === 1 ? "" : "es"}`}, priority ${r.priority}`;
    return { ...base, status: "assigned", source: "directory", approvers: r.approvers, rowIds: r.rowIds, explanation: [...r.explanation, `${head}: ${describe(r.approvers)} (${how}).`] };
  }
  const lines = r?.explanation ?? [];
  const reason = position === null ? `${head}: no position in the stage map` : r === null ? `${head}: no approver of record` : gapReason(position, unitName(data, item), r, data.people);
  if (entry.mode === "if_found") return { ...base, status: "skipped", source: null, approvers: [], rowIds: [], explanation: [...lines, `${reason}. If found: level skipped.`] };

  const noMatch = settingValue(data.policySettings, "routing.noMatch");
  if (noMatch === "skip") return { ...base, status: "skipped", source: null, approvers: [], rowIds: [], explanation: [...lines, `${reason}. Skipped with a warning (no-match rule: Skip).`] };
  if (noMatch === "fallback" && item.process !== "reapproval") {
    const fallback = settingValue(data.policySettings, "routing.fallbackPosition");
    const f = resolveApprovers({ item, level: entry.level, roleType: "primary", asOf, holders, position: fallback }, data);
    if (f.found) {
      return { ...base, status: "assigned", source: "fallback_position", approvers: f.approvers, rowIds: f.rowIds, explanation: [...lines, ...f.explanation, `${reason}. Fallback ${positionLabel(fallback)}: ${describe(f.approvers)}.`] };
    }
    return { ...base, status: "blocked", source: null, approvers: [], rowIds: [], explanation: [...lines, ...f.explanation, `${reason}; the fallback ${positionLabel(fallback)} is empty too. Submit is blocked.`] };
  }
  return { ...base, status: "blocked", source: null, approvers: [], rowIds: [], explanation: [...lines, `${reason}. Submit is blocked.`] };
}

/** Step 7: escalation rows for the level's position, else routing.escalationFallback (next level → fallback position → Admin). */
export function resolveEscalation(item: RoutingItem, level: LevelRouting, all: readonly LevelRouting[], data: RoutingData, asOf: IsoDateTime): EscalationRouting {
  const own = level.approvers.map((a) => ({ personId: a.personId, reason: `is the level ${level.level} approver` }));
  // "The same steps" (§3.3 step 7) include segregation of duties: anyone holding another level on this item is skipped.
  // The next-level step below is the designed exception: it hands the overdue level to the next level's approver.
  const holders: LevelHolder[] = all.filter((l) => l.level !== level.level).flatMap((l) => l.approvers.map((a) => ({ personId: a.personId, level: l.level })));
  const d = resolveApprovers({ item, level: level.level, roleType: "escalation", asOf, exclude: own, holders }, data);
  if (d.found) return { source: "directory", approvers: d.approvers, rowIds: d.rowIds, explanation: [`Escalation for level ${level.level}: ${describe(d.approvers)}.`] };
  const notes = d.removed.length > 0
    ? [...d.explanation, `No eligible escalation row for level ${level.level}: ${[...new Set(d.removed.map((x) => `${nameOf(data.people, x.personId)} ${x.reason}`))].join("; ")}.`]
    : [`No escalation row for level ${level.level}.`];
  for (const step of settingValue(data.policySettings, "routing.escalationFallback")) {
    if (step === "next_level") {
      const next = all.find((l) => l.level > level.level && l.status === "assigned");
      const approvers = next?.approvers.filter((a) => a.personId !== item.initiatorId) ?? [];
      if (next !== undefined && approvers.length > 0) return { source: "next_level", approvers, rowIds: next.rowIds, explanation: [...notes, `Escalation falls to level ${next.level}: ${describe(approvers)}.`] };
    } else if (step === "fallback_position") {
      const fallback = settingValue(data.policySettings, "routing.fallbackPosition");
      const f = resolveApprovers({ item, level: level.level, roleType: "primary", asOf, exclude: own, holders, position: fallback }, data);
      if (f.found) return { source: "fallback_position", approvers: f.approvers, rowIds: f.rowIds, explanation: [...notes, `Escalation falls to the fallback ${positionLabel(fallback)}: ${describe(f.approvers)}.`] };
    } else {
      return { source: "admin", approvers: [], rowIds: [], explanation: [...notes, "Escalation falls to the Admin queue."] };
    }
  }
  return { source: "none", approvers: [], rowIds: [], explanation: [...notes, "No escalation approver."] };
}

export interface RoutingResult {
  itemId: Id;
  process: RuleProcess;
  preset: ApprovalPresetKey;
  asOf: IsoDateTime;
  plan: LevelPlan;
  levels: LevelRouting[];
  funds: { runs: boolean; ruleIds: Id[] };
  principal: { runs: boolean; mode: PrincipalMode; ruleIds: Id[] };
  blocked: boolean;
  blockReasons: string[];
  warnings: string[];
  explanation: string[];
  snapshot: RoutingSnapshot;
  hash: string;
}

const sorted = (xs: readonly string[]): string[] => [...xs].sort();

/** FNV-1a 32-bit (the same function as lib/rng hashString; domain/ may not import lib/rng). */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * A stable hash of the snapshot: the same scope, inputs, rules, rows, persons and step flags give the same hash in any
 * input order. A snapshot missing the inputs or the flags (written before they were hashed) hashes them as null, so it
 * never verifies against a hash that covered them.
 */
export function routingHash(s: RoutingSnapshot): string {
  const inputs = s.inputs as RoutingSnapshot["inputs"] | undefined;
  const canonical = {
    itemId: s.itemId, process: s.process, preset: s.preset,
    scope: Object.fromEntries(DIRECTORY_SCOPE_KEYS.map((k) => [k, s.scope[k]])) as unknown as DirectoryScope,
    activityTypeId: s.activityTypeId, cofundingPct: s.cofundingPct, amount: s.amount,
    inputs: inputs === undefined ? null : { utilisationPct: inputs.utilisationPct ?? null, accountTier: inputs.accountTier ?? null, principalWorkspace: inputs.principalWorkspace },
    ruleIds: sorted(s.ruleIds),
    levels: [...s.levels].sort((a, b) => a.level - b.level).map((l) => ({ level: l.level, status: l.status, personIds: sorted(l.personIds), rowIds: sorted(l.rowIds), escalationPersonIds: sorted(l.escalationPersonIds) })),
    fundsReview: s.fundsReview ?? null, principalStep: s.principalStep ?? null
  };
  return fnv1a(JSON.stringify(canonical)).toString(16).padStart(8, "0");
}

/** Routes an item end to end: levels, approvers (with segregation of duties across levels), escalation, hash. */
export function routeItem(item: RoutingItem, data: RoutingData, asOf: IsoDateTime): RoutingResult {
  const preset = settingValue(data.policySettings, "routing.preset");
  const plan = approvalLevels(data.approvalRules, item, { preset, asOf, stageMap: data.stageMap });
  const holders: LevelHolder[] = [];
  const levels: LevelRouting[] = [];
  for (const level of processLevels(data.stageMap, item.process)) {
    const entry = plan.levels[level - 1];
    const lr = resolveLevel(item, entry, holders, data, asOf);
    levels.push(lr);
    for (const a of lr.approvers) holders.push({ personId: a.personId, level });
  }
  const twins = (item.process === "activity" || item.process === "retro") && settingValue(data.policySettings, "sla.escalateToSecondary");
  const withEscalation = levels.map((l) => (twins && l.status === "assigned" ? { ...l, escalation: resolveEscalation(item, l, levels, data, asOf) } : l));
  const blockReasons = withEscalation.filter((l) => l.status === "blocked").map((l) => l.explanation[l.explanation.length - 1]);
  const warnings = withEscalation.filter((l) => l.status === "skipped" && l.mode === "required").map((l) => l.explanation[l.explanation.length - 1]);
  const snapshot: RoutingSnapshot = {
    itemId: item.id, process: item.process, preset, scope: item.scope, activityTypeId: item.activityTypeId, cofundingPct: item.cofundingPct, amount: item.amount,
    inputs: { utilisationPct: item.utilisationPct, accountTier: item.accountTier, principalWorkspace: item.principalWorkspace },
    ruleIds: plan.matchedRuleIds,
    levels: withEscalation.map((l) => ({ level: l.level, status: l.status, personIds: l.approvers.map((a) => a.personId), rowIds: l.rowIds, escalationPersonIds: l.escalation?.approvers.map((a) => a.personId) ?? [] })),
    fundsReview: plan.funds.mode === "required", principalStep: plan.principal.runs
  };
  const explanation = [
    ...plan.explanation,
    ...(plan.funds.mode === "required" ? ["Funds review runs."] : []),
    ...withEscalation.flatMap((l) => [l.explanation[l.explanation.length - 1], ...(l.escalation === null ? [] : [l.escalation.explanation[l.escalation.explanation.length - 1]])]),
    plan.principal.runs ? "Principal approval runs." : "Principal approval does not run."
  ];
  return {
    itemId: item.id, process: item.process, preset, asOf, plan, levels: withEscalation,
    funds: { runs: plan.funds.mode === "required", ruleIds: plan.funds.ruleIds }, principal: plan.principal,
    blocked: blockReasons.length > 0, blockReasons, warnings, explanation, snapshot: { ...snapshot, ruleIds: sorted(snapshot.ruleIds) }, hash: routingHash(snapshot)
  };
}

/**
 * The integrity check at each approval: Routing_JSON against its hash, and the stored approver fields against
 * Routing_JSON. The hash is computed in the browser with no secret, so it is tamper evidence only together with
 * re-resolution (routingDrift, D36).
 */
export function verifyRouting(snapshot: RoutingSnapshot, storedHash: string, approverFields: Partial<Record<ApprovalLevel, readonly Id[]>>): string[] {
  const issues: string[] = [];
  if (routingHash(snapshot) !== storedHash) issues.push("Routing_JSON does not match its hash.");
  for (const level of APPROVAL_LEVELS) {
    const stored = sorted(approverFields[level] ?? []);
    const routed = sorted(snapshot.levels.find((l) => l.level === level)?.personIds ?? []);
    if (stored.join() !== routed.join()) issues.push(`Level ${level} approvers differ from the routing record.`);
  }
  return issues;
}

/** Levels whose persons differ between the stored routing and a fresh resolution (directory edits or tampering). */
export function routingDrift(stored: RoutingSnapshot, fresh: RoutingResult): ApprovalLevel[] {
  return APPROVAL_LEVELS.filter((level) => {
    const a = sorted(stored.levels.find((l) => l.level === level)?.personIds ?? []);
    const b = sorted(fresh.levels.find((l) => l.level === level)?.approvers.map((x) => x.personId) ?? []);
    return a.join() !== b.join();
  });
}
