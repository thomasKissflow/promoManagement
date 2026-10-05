// Configuration checks for the hub (design v2 §3.3–3.5): directory and delegation validation on save, the coverage,
// segregation-of-duties and catch-all reports, stage map / approval rule / posting rule validators, and the
// "who would approve this?" simulator (routeItem on a scope built from the masters). Pure.
import {
  CUSTOMER_GROUPS, DIRECTORY_SCOPE_KEYS, POSITIONS, type ActivityType, type ApprovalLevel, type ApprovalPresetKey, type ApprovalRule, type CustomerGroup, type Delegation,
  type DirectoryRow, type DirectoryScope, type Id, type IsoDateTime, type OutletClass, type PartnerTier, type Person, type PositionKey, type PostingRule, type RuleProcess,
  type StageMapRow, type TaxClass, type World
} from "@/domain/types";
import { periodsOverlap } from "./common";
import { gapReason, levelStage, positionLabel, resolveApprovers, routeItem, type LevelHolder, type RoutedApprover, type RoutingData, type RoutingItem, type RoutingResult } from "./routing";
import { settingValue } from "./settings";

export type CheckLevel = "error" | "warning" | "info";

export interface ConfigIssue {
  level: CheckLevel;
  code: string;
  rowId: Id | null;
  message: string;
}

const POSITION_KEYS = new Set<string>(POSITIONS.map((p) => p.key));
const isActive = (p: Person | undefined) => p !== undefined && (p.status ?? "active") === "active";
const scopeKey = (r: DirectoryScope) => DIRECTORY_SCOPE_KEYS.map((k) => r[k] ?? "*").join("|");
const isCatchAll = (r: DirectoryScope) => DIRECTORY_SCOPE_KEYS.every((k) => r[k] === null);
const scopesOverlap = (a: DirectoryScope, b: DirectoryScope) => DIRECTORY_SCOPE_KEYS.every((k) => a[k] === null || b[k] === null || a[k] === b[k]);
const FAR = "9999-12-31T00:00:00+04:00";
const nameOf = (people: readonly Person[], id: Id) => people.find((p) => p.id === id)?.name ?? id;

/** Directory validation (§3.3 "Validation in the hub"): list position, duplicates, shadowed rows, joint approvers, inactive people. */
export function directoryIssues(rows: readonly DirectoryRow[], people: readonly Person[]): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const active = rows.filter((r) => r.status === "active");
  for (const r of active) {
    if (!POSITION_KEYS.has(r.position)) issues.push({ level: "error", code: "position_unknown", rowId: r.id, message: `${r.key}: position ${r.position} is not in the position list.` });
    const p = people.find((x) => x.id === r.personId);
    if (p === undefined) issues.push({ level: "error", code: "person_missing", rowId: r.id, message: `${r.key}: person ${r.personId} does not exist.` });
    else if (!isActive(p)) issues.push({ level: "warning", code: "person_inactive", rowId: r.id, message: `${r.key}: ${p.name} ${p.status === "left" ? "has left" : "is inactive"}; the row is ignored at resolution.` });
    if (r.effectiveTo !== null && r.effectiveTo < r.effectiveFrom) issues.push({ level: "error", code: "dates", rowId: r.id, message: `${r.key}: effective to is before effective from.` });
  }
  const groups = new Map<string, DirectoryRow[]>();
  for (const r of active) {
    const k = `${r.position}|${r.roleType}|${r.processScope}|${scopeKey(r)}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const group of groups.values()) {
    for (const r of group) {
      const others = group.filter((o) => o !== r);
      const dup = others.find((o) => o.personId === r.personId);
      if (dup !== undefined && dup.key < r.key) issues.push({ level: "error", code: "duplicate", rowId: r.id, message: `${r.key} repeats ${dup.key}: same position, role type, scope and person.` });
      const live = others.filter((o) => o.personId !== r.personId && isActive(people.find((p) => p.id === o.personId)));
      const shadow = live.filter((o) => o.priority < r.priority).sort((a, b) => a.priority - b.priority)[0];
      if (shadow !== undefined) issues.push({ level: "warning", code: "shadowed", rowId: r.id, message: `${r.key} is shadowed by ${shadow.key} (priority ${shadow.priority} beats ${r.priority}) and never wins.` });
      const joint = live.filter((o) => o.priority === r.priority);
      if (joint.length > 0) issues.push({ level: "info", code: "joint", rowId: r.id, message: `${r.key} and ${joint.map((o) => o.key).join(", ")} are joint approvers: any one may approve.` });
    }
  }
  return issues;
}

/** The issues a directory row would raise on save (the row checked against the rest of the directory). */
export function directoryRowIssues(row: DirectoryRow, rows: readonly DirectoryRow[], people: readonly Person[]): ConfigIssue[] {
  return directoryIssues([...rows.filter((r) => r.id !== row.id), row], people).filter((i) => i.rowId === row.id);
}

const delegationLive = (d: Delegation) => d.status === "planned" || d.status === "active";

/** Delegation validation (§3.3): From ≠ To, dates, From holds a row inside the filter, no overlapping covers. */
export function delegationIssues(d: Delegation, all: readonly Delegation[], directory: readonly DirectoryRow[], people: readonly Person[]): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const err = (code: string, message: string) => issues.push({ level: "error", code, rowId: d.id, message });
  if (d.fromPersonId === d.toPersonId) err("same_person", "From and To must be different people.");
  if (d.endDate !== null && d.endDate < d.startDate) err("dates", "The end date is before the start date.");
  if (d.kind === "cover" && d.endDate === null) err("open_cover", "A temporary cover needs an end date; an open-ended change is a handover.");
  if (!isActive(people.find((p) => p.id === d.toPersonId))) err("to_inactive", `${nameOf(people, d.toPersonId)} is not active.`);
  const holds = directory.some(
    (r) => r.status === "active" && r.personId === d.fromPersonId && (d.position === null || r.position === d.position) && (d.salesUnitId === null || r.salesUnitId === null || r.salesUnitId === d.salesUnitId)
  );
  if (!holds) err("from_holds_nothing", `${nameOf(people, d.fromPersonId)} holds no active directory row inside this filter.`);
  const clash = all.find(
    (o) => o.id !== d.id && o.kind === "cover" && d.kind === "cover" && delegationLive(o) && o.fromPersonId === d.fromPersonId && (o.position === null || d.position === null || o.position === d.position)
      && periodsOverlap(o.startDate, o.endDate ?? FAR, d.startDate, d.endDate ?? FAR)
  );
  if (clash !== undefined) err("overlap", `Overlaps cover ${clash.id} for ${nameOf(people, d.fromPersonId)}: one cover per person and position at a time.`);
  return issues;
}

/** Customer-account scope from the masters (a blank where the master has no value). */
export function scopeForAccount(account: World["retailPartners"][number] | undefined, extra: Partial<DirectoryScope> = {}): DirectoryScope {
  return {
    legalEntityId: account?.legalEntityId ?? null, salesUnitId: account?.salesUnitId ?? null, principalId: null, customerGroup: account?.customerGroup ?? null,
    outletClass: account?.outletClass ?? null, customerChain: account?.chainCode ?? null, customerAccountId: account?.id ?? null, ...extra
  };
}

export interface SimulatorInput {
  process?: RuleProcess;
  initiatorId: Id;
  principalId: Id;
  /** Pick an account to take its unit, group, class, chain and tier; or give the scope columns directly. */
  customerAccountId?: Id | null;
  salesUnitId?: Id | null;
  customerGroup?: CustomerGroup | null;
  outletClass?: OutletClass | null;
  accountTier?: PartnerTier | null;
  activityTypeId?: Id | null;
  cofundingPct: number;
  amount: number;
  utilisationPct?: number | null;
}

export type SimulatorData = RoutingData & Pick<World, "retailPartners" | "principals">;

/** "Who would approve this?": the routing engine on a scope built from the masters, with its explanation. */
export function simulateRouting(input: SimulatorInput, data: SimulatorData, asOf: IsoDateTime): RoutingResult {
  const account = input.customerAccountId == null ? undefined : data.retailPartners.find((r) => r.id === input.customerAccountId);
  const scope = scopeForAccount(account, { principalId: input.principalId });
  if (input.salesUnitId !== undefined && input.salesUnitId !== null) scope.salesUnitId = input.salesUnitId;
  if (input.customerGroup !== undefined && input.customerGroup !== null) scope.customerGroup = input.customerGroup;
  if (input.outletClass !== undefined && input.outletClass !== null) scope.outletClass = input.outletClass;
  if (scope.legalEntityId === null && scope.salesUnitId !== null) scope.legalEntityId = data.salesUnits.find((u) => u.id === scope.salesUnitId)?.legalEntityId ?? null;
  const principal = data.principals.find((p) => p.id === input.principalId);
  const item: RoutingItem = {
    id: "simulation", process: input.process ?? "activity", initiatorId: input.initiatorId, scope, activityTypeId: input.activityTypeId ?? null,
    accountTier: input.accountTier ?? account?.tier ?? null, cofundingPct: input.cofundingPct, amount: input.amount, utilisationPct: input.utilisationPct ?? null,
    principalWorkspace: principal?.workspaceAccess ?? true
  };
  return routeItem(item, data, asOf);
}

/** Levels the active preset can require for a process: any active rule whose mode for the level is not Off. */
export function levelsNeeded(rules: readonly ApprovalRule[], preset: ApprovalPresetKey, process: RuleProcess): ApprovalLevel[] {
  const live = rules.filter((r) => r.status === "active" && r.preset === preset && r.process === process);
  return ([1, 2, 3, 4] as const).filter((l) => live.some((r) => r.levelModes[l - 1] !== "off"));
}

export interface CoverageRow {
  salesUnitId: Id;
  principalId: Id;
  customerGroup: CustomerGroup;
  level: ApprovalLevel;
  position: PositionKey;
  status: "covered" | "gap";
  /** Found through routing.fallbackPosition rather than the level's own position. */
  viaFallback: boolean;
  approvers: RoutedApprover[];
  reason: string | null;
  /**
   * A gap the fallback moved rather than closed: the only candidate here was skipped because the fallback position
   * already put them at this earlier level (segregation of duties). Null otherwise.
   */
  movedFromLevel: ApprovalLevel | null;
}

export interface CoverageReport {
  process: RuleProcess;
  preset: ApprovalPresetKey;
  combos: number;
  rows: CoverageRow[];
  gaps: CoverageRow[];
}

/**
 * Coverage (§3.3): for each Sales unit × Principal × Customer group and each level the active rules can require,
 * does resolution find someone, with segregation of duties applied down the chain? The batch mode of the simulator.
 */
export function coverageReport(data: SimulatorData, asOf: IsoDateTime, process: RuleProcess = "activity"): CoverageReport {
  const preset = settingValue(data.policySettings, "routing.preset");
  const levels = levelsNeeded(data.approvalRules, preset, process);
  const noMatch = settingValue(data.policySettings, "routing.noMatch");
  const fallback = settingValue(data.policySettings, "routing.fallbackPosition");
  const rows: CoverageRow[] = [];
  const units = data.salesUnits.filter((u) => u.status === "active");
  for (const unit of units) {
    for (const principal of data.principals) {
      for (const { key: customerGroup } of CUSTOMER_GROUPS) {
        const item: RoutingItem = {
          id: "coverage", process, initiatorId: "", activityTypeId: null, accountTier: null, cofundingPct: 100, amount: 0, utilisationPct: null, principalWorkspace: true,
          scope: { legalEntityId: unit.legalEntityId, salesUnitId: unit.id, principalId: principal.id, customerGroup, outletClass: null, customerChain: null, customerAccountId: null }
        };
        const holders: LevelHolder[] = [];
        const viaFallbackAt = new Map<Id, ApprovalLevel>();
        for (const level of levels) {
          const position = levelStage(data.stageMap, process, level)?.position;
          if (position == null) continue;
          let r = resolveApprovers({ item, level, roleType: "primary", asOf, holders }, data);
          let viaFallback = false;
          if (!r.found && noMatch === "fallback") {
            const f = resolveApprovers({ item, level, roleType: "primary", asOf, holders, position: fallback }, data);
            if (f.found) (r = f), (viaFallback = true);
          }
          for (const a of r.approvers) {
            holders.push({ personId: a.personId, level });
            if (viaFallback) viaFallbackAt.set(a.personId, level);
          }
          const moved = r.found ? undefined : r.removed.map((x) => viaFallbackAt.get(x.personId)).find((l) => l !== undefined);
          rows.push({
            salesUnitId: unit.id, principalId: principal.id, customerGroup, level, position, status: r.found ? "covered" : "gap", viaFallback, approvers: r.approvers,
            reason: r.found ? null : gapReason(position, unit.name, r, data.people), movedFromLevel: moved ?? null
          });
        }
      }
    }
  }
  return { process, preset, combos: units.length * data.principals.length * CUSTOMER_GROUPS.length, rows, gaps: rows.filter((r) => r.status === "gap") };
}

export interface SodFinding {
  personId: Id;
  name: string;
  positions: PositionKey[];
  rowIds: Id[];
  message: string;
}

/** Segregation-of-duties report (§3.3): people holding two or more positions (primary rows) in overlapping scopes. */
export function sodReport(directory: readonly DirectoryRow[], people: readonly Person[]): SodFinding[] {
  const live = directory.filter((r) => r.status === "active" && r.roleType === "primary" && isActive(people.find((p) => p.id === r.personId)));
  const byPerson = new Map<Id, DirectoryRow[]>();
  for (const r of live) byPerson.set(r.personId, [...(byPerson.get(r.personId) ?? []), r]);
  const out: SodFinding[] = [];
  for (const [personId, rows] of [...byPerson.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const clashing = rows.filter((a) => rows.some((b) => b.position !== a.position && scopesOverlap(a, b)));
    if (clashing.length === 0) continue;
    const positions = [...new Set(clashing.map((r) => r.position))];
    const name = nameOf(people, personId);
    out.push({ personId, name, positions, rowIds: clashing.map((r) => r.id), message: `${name} holds ${positions.map(positionLabel).join(" and ")} in overlapping scopes (${clashing.map((r) => r.key).join(", ")}).` });
  }
  return out;
}

export interface CatchAllEntry {
  position: PositionKey;
  roleType: DirectoryRow["roleType"];
  rowIds: Id[];
  tie: boolean;
  message: string;
}

/** Catch-all report (§3.3): wildcard-only rows per position and role type; two at the same Priority are a tie. */
export function catchAllReport(directory: readonly DirectoryRow[], people: readonly Person[]): CatchAllEntry[] {
  const live = directory.filter((r) => r.status === "active" && isCatchAll(r));
  const groups = new Map<string, DirectoryRow[]>();
  for (const r of live) groups.set(`${r.position}|${r.roleType}`, [...(groups.get(`${r.position}|${r.roleType}`) ?? []), r]);
  return [...groups.values()].map((rows) => {
    const activeRows = rows.filter((r) => isActive(people.find((p) => p.id === r.personId)));
    const best = Math.min(...activeRows.map((r) => r.priority));
    const tie = activeRows.filter((r) => r.priority === best).length > 1;
    const head = `${positionLabel(rows[0].position)}${rows[0].roleType === "escalation" ? " (escalation)" : ""}`;
    return {
      position: rows[0].position, roleType: rows[0].roleType, rowIds: rows.map((r) => r.id), tie,
      message: tie ? `${head}: catch-alls ${rows.map((r) => r.key).join(", ")} tie at priority ${best}; they act as joint approvers.` : `${head}: catch-all ${rows.map((r) => r.key).join(", ")}.`
    };
  });
}

/** Stage map validation: unique codes, twins point at a code, level stages carry a position, at most one stage per level. */
export function stageMapIssues(stageMap: readonly StageMapRow[]): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const codes = new Set<string>();
  for (const s of stageMap) {
    if (codes.has(s.stageCode)) issues.push({ level: "error", code: "duplicate_code", rowId: s.id, message: `Stage code ${s.stageCode} appears twice.` });
    codes.add(s.stageCode);
  }
  for (const s of stageMap.filter((x) => x.status === "active")) {
    if (s.overdueTwinOf !== null && !codes.has(s.overdueTwinOf)) issues.push({ level: "error", code: "twin_target", rowId: s.id, message: `${s.stageCode} is the overdue twin of ${s.overdueTwinOf}, which does not exist.` });
    if (s.approvalLevel !== null && s.position === null) issues.push({ level: "error", code: "level_position", rowId: s.id, message: `${s.stageCode} is approval level ${s.approvalLevel} but has no position.` });
    const same = stageMap.filter((o) => o.status === "active" && o.process === s.process && o.approvalLevel !== null && o.approvalLevel === s.approvalLevel && o.overdueTwinOf === null);
    if (s.overdueTwinOf === null && s.approvalLevel !== null && same.length > 1 && same[0] !== s) issues.push({ level: "error", code: "level_twice", rowId: s.id, message: `${s.process} has two stages for level ${s.approvalLevel}.` });
  }
  return issues;
}

/** Approval rule validation: bounds, co-funding within 0–100, dates, a known activity type. */
export function approvalRuleIssues(rules: readonly ApprovalRule[], activityTypes: readonly ActivityType[]): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const types = new Set(activityTypes.map((t) => t.id));
  for (const r of rules.filter((x) => x.status === "active")) {
    const err = (code: string, message: string) => issues.push({ level: "error", code, rowId: r.id, message: `${r.name}: ${message}` });
    if (r.cofundingMin < 0 || r.cofundingMax > 100 || r.cofundingMin > r.cofundingMax) err("cofunding", "co-funding bounds must sit within 0–100 with min ≤ max.");
    if (r.amountMin !== null && r.amountMax !== null && r.amountMin > r.amountMax) err("amount", "amount min is above amount max.");
    if (r.effectiveTo !== null && r.effectiveTo < r.effectiveFrom) err("dates", "effective to is before effective from.");
    if (r.activityTypeId !== null && !types.has(r.activityTypeId)) err("activity_type", `activity type ${r.activityTypeId} does not exist.`);
  }
  return issues;
}

const untaxedCode = (code: string | null, classes: readonly TaxClass[]) => code !== null && !classes.some((c) => c.status === "active" && c.taxCode === code && c.ratePct > 0);

/** Posting rule validation (§3.5): duplicate keys, missing combinations, an untaxed code that calculates tax, NA ≠ NO. */
export function postingRuleIssues(rules: readonly PostingRule[], classes: readonly TaxClass[]): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const live = rules.filter((r) => r.status === "active");
  const keyOf = (r: PostingRule) => [r.kind, r.entityCountry, r.customerCountry, r.principalOrigin, r.postingClass, r.fundCheck].join("|");
  const seen = new Map<string, Id>();
  for (const r of live) {
    const k = keyOf(r);
    if (seen.has(k)) issues.push({ level: "error", code: "duplicate_key", rowId: r.id, message: `${r.id} repeats the key of ${seen.get(k)}.` });
    else seen.set(k, r.id);
    if (r.kind === "principal_tax" && r.taxCalculated === true && untaxedCode(r.taxCode, classes)) {
      issues.push({ level: "warning", code: "untaxed_calculates", rowId: r.id, message: `${r.id}: tax code ${r.taxCode} is untaxed but Tax_Calculated is Yes.` });
    }
  }
  for (const origin of ["local", "foreign"] as const) {
    for (const postingClass of ["discount", "service"] as const) {
      for (const fundCheck of ["na", "yes", "no"] as const) {
        if (!live.some((r) => r.kind === "recovery" && r.principalOrigin === origin && r.postingClass === postingClass && r.fundCheck === fundCheck)) {
          issues.push({ level: "warning", code: "recovery_missing", rowId: null, message: `No recovery rule for ${origin} × ${postingClass} × ${fundCheck.toUpperCase()}: such an item cannot post.` });
        }
      }
    }
  }
  for (const r of live.filter((x) => x.kind === "principal_tax" && x.fundCheck === "na")) {
    const no = live.find((o) => o.kind === "principal_tax" && o.fundCheck === "no" && o.entityCountry === r.entityCountry && o.principalOrigin === r.principalOrigin && o.postingClass === r.postingClass);
    if (no !== undefined && (no.taxCode !== r.taxCode || no.taxCalculated !== r.taxCalculated)) {
      issues.push({ level: "info", code: "na_differs_from_no", rowId: r.id, message: `${r.entityCountry} × ${r.principalOrigin} × ${r.postingClass}: fund check NA gives ${r.taxCode} but NO gives ${no.taxCode}. Review.` });
    }
  }
  return issues;
}
