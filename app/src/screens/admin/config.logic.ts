// Admin › Configuration (rebase T1.4, design v2 §3.1): the views behind the hub's editors. Code computes everything
// shown here from the configuration rows and the same engines the services and the routing use (approvalLevels,
// simulateRouting, the reports, postingSplit); nothing is retyped and nothing comes from a model.
import { approvalLevels, postingSplit, processLevels, settingValue, simulateRouting, type PostingPreview, type RoutingResult, type SimulatorData, type SimulatorInput } from "@/domain/engines";
import {
  APPROVAL_PRESETS, CONFIG_COLLECTION_KEYS, CONFIG_LABELS, CONFIG_POLICY_DEFAULTS, CONFIG_RECORD_KIND, type ActivityEntry, type ActivityType, type ApprovalLevel, type ApprovalPresetKey, type ApprovalRule,
  type LevelMode, type NotificationRecipient, type PartnerTier, type PolicyGroup, type PolicyKey, type PolicySetting, type PolicyValues, type RecordKind, type RuleProcess, type StageMapRow, type World
} from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { parseNumber } from "./configForm.logic";

export const CONFIG_HUB_KEYS = [...CONFIG_COLLECTION_KEYS, "people", "principals", "retailPartners", "activity"] as const;
export type HubSlice = Pick<World, (typeof CONFIG_HUB_KEYS)[number]>;

const L = CONFIG_LABELS;

// ── tabs ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const CONFIG_TABS = [
  { key: "rules", label: "Approval rules" },
  { key: "directory", label: "Approver directory" },
  { key: "delegation", label: "Delegation" },
  { key: "stages", label: "Stage map" },
  { key: "types", label: "Activity types" },
  { key: "notifications", label: "Notifications" },
  { key: "finance", label: "Finance mapping" },
  { key: "policies", label: "Policy timers" },
  { key: "organisation", label: "Organisation" },
  { key: "log", label: "Change log" }
] as const;
export type ConfigTab = (typeof CONFIG_TABS)[number]["key"];

export function tabFrom(param: string | null): ConfigTab {
  return CONFIG_TABS.find((t) => t.key === param)?.key ?? "rules";
}

// ── approval rules and presets (§3.2) ───────────────────────────────────────────────────────────────────────────
export const PRESET_KEYS: ApprovalPresetKey[] = ["reference", "governed", "lean", "custom"];
export const RULE_PROCESSES: RuleProcess[] = ["activity", "agreement", "reapproval", "retro"];
export const MODE_SHORT: Record<LevelMode, string> = { required: "Required", if_found: "If found", off: "Off" };
const TIER_LABEL: Record<PartnerTier, string> = { strategic: "Strategic", key: "Key", standard: "Standard" };

/** The conditions a rule applies under, in words ("Always" when it has none). */
export function ruleConditions(r: ApprovalRule, types: readonly ActivityType[]): string[] {
  const out: string[] = [];
  if (r.cofundingMin === 100 && r.cofundingMax === 100) out.push("Principal funds 100%");
  else if (r.cofundingMin === 0 && r.cofundingMax < 100 && r.cofundingMax >= 99) out.push("Co-funding below 100%");
  else if (!(r.cofundingMin === 0 && r.cofundingMax === 100)) out.push(`Co-funding ${r.cofundingMin}–${r.cofundingMax}%`);
  if (r.principalWorkspace !== "any") out.push(r.principalWorkspace === "yes" ? "Principal uses the workspace" : "Principal has no workspace");
  const from = (n: number) => (Number.isInteger(n) ? `from ${formatAed(n)}` : `above ${formatAed(Math.floor(n))}`);
  if (r.amountMin !== null && r.amountMax !== null) out.push(`Amount ${from(r.amountMin)} to ${formatAed(r.amountMax)}`);
  else if (r.amountMin !== null) out.push(`Amount ${from(r.amountMin)}`);
  else if (r.amountMax !== null) out.push(`Amount up to ${formatAed(r.amountMax)}`);
  if (r.utilisationMin !== null) out.push(`Envelope use at least ${r.utilisationMin}% after the plan`);
  if (r.activityTypeId !== null) out.push(`Type: ${types.find((t) => t.id === r.activityTypeId)?.name ?? r.activityTypeId}`);
  if (r.customerGroup !== null) out.push(L.customerGroup[r.customerGroup]);
  if (r.accountTier !== null) out.push(`${TIER_LABEL[r.accountTier]} accounts`);
  if (r.effectiveTo !== null) out.push(`Until ${formatDate(r.effectiveTo)}`);
  return out.length === 0 ? ["Always"] : out;
}

export function rulesOf(rules: readonly ApprovalRule[], preset: ApprovalPresetKey): ApprovalRule[] {
  return rules.filter((r) => r.preset === preset).sort((a, b) => RULE_PROCESSES.indexOf(a.process) - RULE_PROCESSES.indexOf(b.process) || a.order - b.order || a.id.localeCompare(b.id));
}

/** A sample item the preset diff routes under both presets (approvalLevels only reads these fields). */
export interface PresetScenario {
  key: string;
  label: string;
  process: RuleProcess;
  cofundingPct: number;
  amount: number;
  utilisationPct: number | null;
  accountTier: PartnerTier | null;
  activityTypeId: string | null;
  principalWorkspace: boolean;
}

/** A sample item for the preset diff; its label prints the amount with formatAed. */
const scenario = (key: string, title: string, s: Omit<PresetScenario, "key" | "label">): PresetScenario => ({ key, label: `${title}, ${formatAed(s.amount)}`, ...s });

export const PRESET_SCENARIOS: PresetScenario[] = [
  scenario("small", "Fully principal-funded", { process: "activity", cofundingPct: 100, amount: 120_000, utilisationPct: 60, accountTier: "standard", activityTypeId: null, principalWorkspace: true }),
  scenario("cofunded", "Co-funded 60%", { process: "activity", cofundingPct: 60, amount: 250_000, utilisationPct: 60, accountTier: "key", activityTypeId: null, principalWorkspace: true }),
  scenario("large", "Fully funded", { process: "activity", cofundingPct: 100, amount: 750_000, utilisationPct: 70, accountTier: "key", activityTypeId: null, principalWorkspace: true }),
  scenario("strategic", "Strategic account", { process: "activity", cofundingPct: 100, amount: 300_000, utilisationPct: 50, accountTier: "strategic", activityTypeId: null, principalWorkspace: true }),
  scenario("envelope", "Envelope at 95% after the plan", { process: "activity", cofundingPct: 100, amount: 200_000, utilisationPct: 95, accountTier: "standard", activityTypeId: null, principalWorkspace: true }),
  scenario("branding", "Shelf branding", { process: "activity", cofundingPct: 100, amount: 80_000, utilisationPct: 40, accountTier: "standard", activityTypeId: "at-shelf-branding", principalWorkspace: true }),
  scenario("agreement", "Trade agreement", { process: "agreement", cofundingPct: 100, amount: 400_000, utilisationPct: null, accountTier: "key", activityTypeId: null, principalWorkspace: true }),
  scenario("retro", "Retroactive, co-funded 50%", { process: "retro", cofundingPct: 50, amount: 60_000, utilisationPct: null, accountTier: "standard", activityTypeId: null, principalWorkspace: true })
];

export interface PlanSummary {
  levels: Array<{ level: ApprovalLevel; mode: LevelMode }>;
  funds: boolean;
  principal: boolean;
  noRuleMatched: boolean;
  /** One line, e.g. "L1 Required · L2 Required · L3 Required · L4 Off · principal". */
  text: string;
}

export function planSummary(rules: readonly ApprovalRule[], stageMap: readonly StageMapRow[], preset: ApprovalPresetKey, s: PresetScenario, asOf: string): PlanSummary {
  const item = {
    id: s.key, process: s.process, initiatorId: "", activityTypeId: s.activityTypeId, accountTier: s.accountTier, cofundingPct: s.cofundingPct, amount: s.amount, utilisationPct: s.utilisationPct,
    principalWorkspace: s.principalWorkspace,
    scope: { legalEntityId: null, salesUnitId: null, principalId: null, customerGroup: null, outletClass: null, customerChain: null, customerAccountId: null }
  };
  const plan = approvalLevels(rules, item, { preset, asOf, stageMap });
  const levels = processLevels(stageMap, s.process).map((level) => ({ level, mode: plan.levels[level - 1].mode }));
  const parts = levels.map((l) => `L${l.level} ${MODE_SHORT[l.mode]}`);
  if (plan.funds.mode === "required") parts.push("funds review");
  if (plan.principal.runs) parts.push("principal");
  return { levels, funds: plan.funds.mode === "required", principal: plan.principal.runs, noRuleMatched: plan.noRuleMatched, text: plan.noRuleMatched ? `No rule: every level required (fail safe)` : parts.join(" · ") };
}

export interface PresetDiff {
  from: ApprovalPresetKey;
  to: ApprovalPresetKey;
  controls: Array<{ label: string; from: string; to: string; changed: boolean }>;
  scenarios: Array<{ scenario: PresetScenario; from: PlanSummary; to: PlanSummary; changed: boolean }>;
  ruleCounts: { from: number; to: number };
  changedCount: number;
}

const NO_MATCH_LABEL = { block: "Block submit", fallback: "Fallback position", skip: "Skip the level" } as const;
const SOD_LABEL = { next_candidate: "Next candidate", off: "Off" } as const;

/** What switching the active preset changes: its two controls, and how each sample item would route. */
export function presetDiff(w: Pick<HubSlice, "approvalRules" | "stageMap" | "policySettings">, to: ApprovalPresetKey, asOf: string): PresetDiff {
  const from = settingValue(w.policySettings, "routing.preset");
  const fromNoMatch = settingValue(w.policySettings, "routing.noMatch");
  const fromSod = settingValue(w.policySettings, "routing.sod");
  const target = APPROVAL_PRESETS[to].controls;
  const controls = [
    { label: "When no approver is found", from: NO_MATCH_LABEL[fromNoMatch], to: NO_MATCH_LABEL[target.noMatch], changed: fromNoMatch !== target.noMatch },
    { label: "Segregation of duties", from: SOD_LABEL[fromSod], to: SOD_LABEL[target.sod], changed: fromSod !== target.sod }
  ];
  const scenarios = PRESET_SCENARIOS.map((scenario) => {
    const a = planSummary(w.approvalRules, w.stageMap, from, scenario, asOf);
    const b = planSummary(w.approvalRules, w.stageMap, to, scenario, asOf);
    return { scenario, from: a, to: b, changed: a.text !== b.text };
  });
  const live = (p: ApprovalPresetKey) => w.approvalRules.filter((r) => r.preset === p && r.status === "active").length;
  return { from, to, controls, scenarios, ruleCounts: { from: live(from), to: live(to) }, changedCount: scenarios.filter((s) => s.changed).length + controls.filter((c) => c.changed).length };
}

/** A copy of each active rule of one preset, for another (Custom starts from a copy, §3.2). Ids are given on save. */
export function copyRules(rules: readonly ApprovalRule[], from: ApprovalPresetKey, to: ApprovalPresetKey): Array<Omit<ApprovalRule, "id">> {
  return rulesOf(rules, from)
    .filter((r) => r.status === "active")
    .map(({ id: _id, ...r }) => ({ ...r, preset: to, notes: r.notes === "" ? `Copied from the ${L.preset[from]} preset` : `${r.notes} (copied from ${L.preset[from]})` }));
}

// ── policy timers and switches (§3.6), the dirty-save pattern ─────────────────────────────────────────────────────
export type PolicyControl =
  | { kind: "number"; whole: boolean }
  | { kind: "bool" }
  | { kind: "choice"; options: Array<{ value: string; label: string; raw: unknown }> }
  | { kind: "list"; options: Array<{ value: string; label: string; raw: unknown }> };

const choice = (m: Record<string, string>) => Object.entries(m).map(([value, label]) => ({ value, label, raw: value as unknown }));
const levelChoice = () => ([1, 2, 3, 4] as const).map((n) => ({ value: String(n), label: `Level ${n}`, raw: n as unknown }));

const POLICY_CHOICES: Partial<Record<PolicyKey, PolicyControl>> = {
  "routing.preset": { kind: "choice", options: choice(L.preset) },
  "envelope.gate": { kind: "choice", options: choice({ advisory: "Advisory", blocking: "Blocking", off: "Off" }) },
  "routing.noMatch": { kind: "choice", options: choice(NO_MATCH_LABEL) },
  "routing.fallbackPosition": { kind: "choice", options: choice(L.position) },
  "routing.sod": { kind: "choice", options: choice(SOD_LABEL) },
  "finance.assignment": { kind: "choice", options: choice({ role_queue_preferred: "Role queue, directory-preferred reviewer", role_queue: "Role queue only" }) },
  "agreement.principalApproval": { kind: "choice", options: choice(L.principalMode) },
  "erp.postingDelay": { kind: "choice", options: choice({ next_catch_up: "At the next catch-up", immediate: "Immediately" }) },
  "erp.statusConvention.activity": { kind: "choice", options: choice({ pending: "Level now pending", last_approved: "Last level approved" }) },
  "erp.statusConvention.agreement": { kind: "choice", options: choice({ pending: "Level now pending", last_approved: "Last level approved" }) },
  "cancel.duringCampaignLevel": { kind: "choice", options: levelChoice() },
  "cancel.approverLevel": { kind: "choice", options: levelChoice() },
  "deduction.claimerPositions": { kind: "list", options: choice(L.position) },
  "retro.approvalLevels": { kind: "list", options: levelChoice() },
  "routing.escalationFallback": { kind: "list", options: choice({ next_level: "Next level's approver", fallback_position: "Fallback position", admin: "Admin queue" }) }
};

export function policyControl(key: PolicyKey): PolicyControl {
  const c = POLICY_CHOICES[key];
  if (c !== undefined) return c;
  const def = CONFIG_POLICY_DEFAULTS[key];
  return typeof def === "boolean" ? { kind: "bool" } : { kind: "number", whole: /Days$|Pct$/.test(key) };
}

/** What the control shows for a value: numbers as text, lists as option values, choices as option value. */
export type PolicyDraftValue = string | boolean | string[];
export type PolicyDraft = Partial<Record<PolicyKey, PolicyDraftValue>>;

export function policyInput(key: PolicyKey, value: unknown): PolicyDraftValue {
  const c = policyControl(key);
  if (c.kind === "bool") return value === true;
  if (c.kind === "number") return typeof value === "number" ? String(value) : "";
  if (c.kind === "list") return Array.isArray(value) ? c.options.filter((o) => value.includes(o.raw)).map((o) => o.value) : [];
  return c.options.find((o) => o.raw === value)?.value ?? "";
}

export function policyValueText(s: Pick<PolicySetting, "key" | "value" | "unit">): string {
  const c = policyControl(s.key);
  if (c.kind === "bool") return s.value === true ? "On" : "Off";
  if (c.kind === "number") return s.unit === "AED" ? formatAed(s.value as number) : `${s.value as number}${s.unit === null ? "" : ` ${s.unit}`}`;
  if (c.kind === "list") return c.options.filter((o) => (s.value as unknown[]).includes(o.raw)).map((o) => o.label).join(", ");
  return c.options.find((o) => o.raw === s.value)?.label ?? String(s.value);
}

export interface PolicyChange {
  key: PolicyKey;
  label: string;
  value: PolicyValues[PolicyKey];
  from: string;
  to: string;
}

/** The edited keys that differ from what is stored, parsed, with an error per key that does not parse. */
export function policyChanges(settings: readonly PolicySetting[], draft: PolicyDraft): { changes: PolicyChange[]; errors: Partial<Record<PolicyKey, string>> } {
  const changes: PolicyChange[] = [];
  const errors: Partial<Record<PolicyKey, string>> = {};
  for (const s of settings) {
    const d = draft[s.key];
    if (d === undefined || s.locked) continue;
    if (JSON.stringify(d) === JSON.stringify(policyInput(s.key, s.value))) continue;
    const c = policyControl(s.key);
    let value: unknown;
    if (c.kind === "bool") value = d === true;
    else if (c.kind === "number") {
      const n = parseNumber(typeof d === "string" ? d : "");
      if (n === null || n < 0) {
        errors[s.key] = "Enter a number of zero or more.";
        continue;
      }
      if (c.whole && !Number.isInteger(n)) {
        errors[s.key] = "Enter a whole number.";
        continue;
      }
      value = n;
    } else if (c.kind === "list") {
      const picked = Array.isArray(d) ? d : [];
      value = c.options.filter((o) => picked.includes(o.value)).map((o) => o.raw);
      if ((value as unknown[]).length === 0) {
        errors[s.key] = "Choose at least one.";
        continue;
      }
    } else value = c.options.find((o) => o.value === d)?.raw;
    const next = { ...s, value: value as PolicySetting["value"] };
    changes.push({ key: s.key, label: s.label, value: value as PolicyValues[PolicyKey], from: policyValueText(s), to: policyValueText(next) });
  }
  return { changes, errors };
}

export const POLICY_GROUP_ORDER: PolicyGroup[] = ["timers", "routing", "cancellation", "finance", "agreements", "notifications", "imports"];

export function policyGroups(settings: readonly PolicySetting[]): Array<{ group: PolicyGroup; label: string; settings: PolicySetting[] }> {
  return POLICY_GROUP_ORDER.map((group) => ({ group, label: L.policyGroup[group], settings: settings.filter((s) => s.group === group && s.key !== "routing.preset") })).filter((g) => g.settings.length > 0);
}

// ── notification rules (§3.8) ───────────────────────────────────────────────────────────────────────────────────
export function recipientText(r: NotificationRecipient): string {
  switch (r.kind) {
    case "initiator": return "Initiator";
    case "level_approvers": return r.level === "current" ? "Current level's approvers" : r.level === "previous" ? "Previous level's approvers" : `Level ${r.level} approvers`;
    case "approvers_of_record": return "Approvers of record";
    case "escalation": return "Escalation approver";
    case "finance_reviewer": return "Finance reviewer";
    case "posting_approver": return "Posting approver";
    case "principal_contacts": return r.contactRole === null ? "Principal contacts" : `Principal ${L.contactRole[r.contactRole].toLowerCase()} contacts`;
    case "customer_contact": return "Customer contact";
    case "admin": return "Admin";
    case "requester": return "Requester";
    case "route_owner": return "Dispute route owner";
    case "claimers": return "Deduction claimers";
    case "role_queue": return r.role === "finance" ? "Commercial Finance queue" : "Claims queue";
    case "agreement_owner": return "Agreement owner";
    case "delegate": return "Delegate";
    case "absent_person": return "Absent person";
  }
}

/** Every recipient a rule can name, as one option each (parameterised kinds once per parameter). */
export const RECIPIENT_OPTIONS: NotificationRecipient[] = [
  { kind: "initiator" },
  { kind: "level_approvers", level: "current" },
  { kind: "level_approvers", level: "previous" },
  ...([1, 2, 3, 4] as const).map((level): NotificationRecipient => ({ kind: "level_approvers", level })),
  { kind: "approvers_of_record" },
  { kind: "escalation" },
  { kind: "finance_reviewer" },
  { kind: "posting_approver" },
  { kind: "principal_contacts", contactRole: null },
  ...(["trade", "marketing", "finance", "claims"] as const).map((contactRole): NotificationRecipient => ({ kind: "principal_contacts", contactRole })),
  { kind: "customer_contact" },
  { kind: "admin" },
  { kind: "requester" },
  { kind: "route_owner" },
  { kind: "claimers" },
  { kind: "role_queue", role: "finance" },
  { kind: "role_queue", role: "claims" },
  { kind: "agreement_owner" },
  { kind: "delegate" },
  { kind: "absent_person" }
];
export const recipientKey = (r: NotificationRecipient): string => JSON.stringify(r);

// ── CSV export (§3.1: directory, rules, stage map and posting rules) ──────────────────────────────────────────────
export function toCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null>>): string {
  const cell = (v: string | number | boolean | null) => {
    const s = v === null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export function directoryCsv(w: Pick<HubSlice, "approverDirectory" | "people" | "salesUnits" | "principals" | "legalEntities" | "retailPartners">): string {
  const name = <T extends { id: string; name: string }>(xs: readonly T[], id: string | null) => (id === null ? "" : xs.find((x) => x.id === id)?.name ?? id);
  return toCsv(
    ["Directory_Key", "Process_Scope", "Position", "Role_Type", "Person", "Legal_Entity", "Sales_Unit", "Principal", "Customer_Group", "Outlet_Class", "Customer_Chain", "Customer_Account", "Priority", "Effective_From", "Effective_To", "Status", "Source", "Notes"],
    w.approverDirectory.map((r) => [
      r.key, L.directoryScope[r.processScope], L.position[r.position], L.directoryRoleType[r.roleType], name(w.people, r.personId), name(w.legalEntities, r.legalEntityId), name(w.salesUnits, r.salesUnitId),
      name(w.principals, r.principalId), r.customerGroup === null ? "" : L.customerGroup[r.customerGroup], r.outletClass === null ? "" : L.outletClass[r.outletClass], r.customerChain, name(w.retailPartners, r.customerAccountId),
      r.priority, r.effectiveFrom.slice(0, 10), r.effectiveTo?.slice(0, 10) ?? "", L.configStatus[r.status], L.directorySource[r.source], r.notes
    ])
  );
}

export function rulesCsv(rules: readonly ApprovalRule[], types: readonly ActivityType[]): string {
  return toCsv(
    ["Rule_Name", "Preset", "Process", "Rule_Order", "Conditions", "L1_Mode", "L2_Mode", "L3_Mode", "L4_Mode", "Funds_Mode", "Principal_Mode", "Effective_From", "Effective_To", "Status", "Rule_Notes"],
    PRESET_KEYS.flatMap((p) => rulesOf(rules, p)).map((r) => [
      r.name, L.preset[r.preset], L.ruleProcess[r.process], r.order, ruleConditions(r, types).join("; "), ...r.levelModes.map((m) => L.levelMode[m]), L.fundsMode[r.fundsMode], L.principalMode[r.principalMode],
      r.effectiveFrom.slice(0, 10), r.effectiveTo?.slice(0, 10) ?? "", L.configStatus[r.status], r.notes
    ])
  );
}

export function stageMapCsv(rows: readonly StageMapRow[]): string {
  return toCsv(
    ["Process", "Stage_Code", "Native_Step_Name", "Label", "Spine_Stage", "Approval_Level", "Position", "Is_Overdue_Twin_Of", "ERP_Status", "ERP_SendBack_Status", "ERP_Cancel_Status", "Cancel_Phase", "Open_Closed", "Sort_Order", "Status"],
    [...rows].sort((a, b) => a.process.localeCompare(b.process) || a.sortOrder - b.sortOrder).map((r) => [
      L.stageProcess[r.process], r.stageCode, r.nativeStepName, r.label, L.spineStage[r.spineStage], r.approvalLevel, r.position === null ? "" : L.position[r.position], r.overdueTwinOf, r.erpStatus, r.erpSendBackStatus,
      r.erpCancelStatus, r.cancelPhase === null ? "" : L.cancelPhase[r.cancelPhase], L.openClosed[r.openClosed], r.sortOrder, L.configStatus[r.status]
    ])
  );
}

export function postingRulesCsv(rows: HubSlice["postingRules"]): string {
  const opt = (m: Record<string, string>, v: string | null) => (v === null ? "" : m[v] ?? v);
  return toCsv(
    ["Rule_Kind", "Principal_Origin", "Posting_Class", "Fund_Check", "Entity_Country", "Customer_Country", "Method", "Document_Type", "Posting_Key", "Debit_Note_Required", "Tax_Code", "Tax_Calculated", "Status", "Notes"],
    rows.map((r) => [
      L.postingRuleKind[r.kind], opt(L.principalOrigin, r.principalOrigin), opt(L.postingClass, r.postingClass), opt(L.fundCheck, r.fundCheck), r.entityCountry, r.customerCountry, opt(L.recoveryMethod, r.method),
      r.documentType, r.postingKey, r.debitNoteRequired === null ? "" : r.debitNoteRequired ? "Yes" : "No", r.taxCode, r.taxCalculated === null ? "" : r.taxCalculated ? "Yes" : "No", L.configStatus[r.status], r.notes
    ])
  );
}

// ── change log (audit: every configuration and master write) ──────────────────────────────────────────────────
const CONFIG_KINDS = new Set<RecordKind>([...Object.values(CONFIG_RECORD_KIND), "principal", "retailPartner", "person"]);
const KIND_LABEL: Partial<Record<RecordKind, string>> = {
  legalEntity: "Legal entity", salesUnit: "Sales unit", activityType: "Activity type", approvalRule: "Approval rule", directoryRow: "Approver directory", delegation: "Delegation",
  notificationRule: "Notification rule", notification: "Notification log", stageMapRow: "Stage map", taxClass: "Tax class", glAccount: "GL account", postingRule: "Posting rule",
  principalMargin: "Principal margin", disputeRoute: "Dispute route", policySetting: "Policy", principal: "Principal", retailPartner: "Customer account", person: "Person"
};

export interface ChangeRow {
  entry: ActivityEntry;
  area: string;
  who: string;
}

/** Configuration and master writes, newest first, with who made them. */
export function configChanges(w: Pick<HubSlice, "activity" | "people">): ChangeRow[] {
  return w.activity
    .filter((a) => CONFIG_KINDS.has(a.recordRef.kind))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .map((entry) => ({
      entry,
      area: KIND_LABEL[entry.recordRef.kind] ?? entry.recordRef.kind,
      who: entry.actor.kind === "human" ? w.people.find((p) => p.id === (entry.actor as { personId: string }).personId)?.name ?? (entry.actor as { personId: string }).personId : "An agent"
    }));
}

// ── the simulator ("who would approve this?") ─────────────────────────────────────────────────────────────────
export interface SimForm {
  process: "activity" | "agreement" | "retro";
  initiatorId: string;
  principalId: string;
  customerAccountId: string;
  salesUnitId: string;
  customerGroup: string;
  activityTypeId: string;
  cofundingPct: string;
  amount: string;
  utilisationPct: string;
  /** yyyy-mm-dd: route as of this day (a delegation shows inside its window). */
  asOfDay: string;
}

export function defaultSimForm(w: Pick<HubSlice, "people" | "principals" | "retailPartners">, asOf: string): SimForm {
  const initiator = w.people.find((p) => p.role === "trade" && (p.status ?? "active") === "active");
  const principal = w.principals.find((p) => p.id === "pr-verdalia") ?? w.principals[0];
  const account = w.retailPartners.find((r) => r.id === "rp-dunefresh") ?? w.retailPartners[0];
  return {
    process: "activity", initiatorId: initiator?.id ?? "", principalId: principal?.id ?? "", customerAccountId: account?.id ?? "", salesUnitId: "", customerGroup: "", activityTypeId: "",
    cofundingPct: "100", amount: "240,000", utilisationPct: "", asOfDay: asOf.slice(0, 10)
  };
}

export interface SimOutcome {
  input: SimulatorInput | null;
  errors: Partial<Record<keyof SimForm, string>>;
  result: RoutingResult | null;
}

export function runSimulator(form: SimForm, data: SimulatorData, asOf: string): SimOutcome {
  const errors: SimOutcome["errors"] = {};
  const cof = parseNumber(form.cofundingPct);
  const amount = parseNumber(form.amount);
  const util = form.utilisationPct.trim() === "" ? null : parseNumber(form.utilisationPct);
  if (cof === null || cof < 0 || cof > 100) errors.cofundingPct = "Enter 0 to 100.";
  if (amount === null || amount < 0) errors.amount = "Enter an amount of zero or more.";
  if (form.utilisationPct.trim() !== "" && (util === null || util < 0)) errors.utilisationPct = "Enter a percentage, or leave it blank.";
  if (form.initiatorId === "") errors.initiatorId = "Choose who raises it.";
  if (form.principalId === "") errors.principalId = "Choose a principal.";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(form.asOfDay) ? `${form.asOfDay}T12:00:00+04:00` : asOf;
  if (Object.keys(errors).length > 0 || cof === null || amount === null) return { input: null, errors, result: null };
  const input: SimulatorInput = {
    process: form.process, initiatorId: form.initiatorId, principalId: form.principalId, customerAccountId: form.customerAccountId === "" ? null : form.customerAccountId,
    salesUnitId: form.salesUnitId === "" ? null : form.salesUnitId, customerGroup: form.customerGroup === "" ? null : (form.customerGroup as SimulatorInput["customerGroup"]),
    activityTypeId: form.activityTypeId === "" ? null : form.activityTypeId, cofundingPct: cof, amount, utilisationPct: util
  };
  return { input, errors, result: simulateRouting(input, data, day) };
}

// ── posting preview on a sample (§3.5) ────────────────────────────────────────────────────────────────────────
export interface PostingForm {
  principalId: string;
  customerAccountId: string;
  activityTypeId: string;
  cofundingPct: string;
  gross: string;
  taxClass: string;
  fund: "covers" | "short" | "unknown";
}

export function defaultPostingForm(w: Pick<HubSlice, "principals" | "retailPartners" | "activityTypes" | "legalEntities">): PostingForm {
  const principal = w.principals.find((p) => (p.fundAccount ?? null) !== null) ?? w.principals[0];
  const type = w.activityTypes.find((t) => t.status === "active" && t.postingClass === "discount") ?? w.activityTypes[0];
  const entity = w.legalEntities.find((e) => e.status === "active");
  return { principalId: principal?.id ?? "", customerAccountId: w.retailPartners[0]?.id ?? "", activityTypeId: type?.id ?? "", cofundingPct: "60", gross: "105,000", taxClass: entity?.defaultTaxClass ?? "standard", fund: "covers" };
}

export function runPosting(form: PostingForm, w: Pick<HubSlice, "principals" | "retailPartners" | "activityTypes" | "legalEntities" | "taxClasses" | "postingRules" | "glAccounts" | "principalMargins" | "policySettings">): { preview: PostingPreview | null; error: string | null } {
  const principal = w.principals.find((p) => p.id === form.principalId);
  const account = w.retailPartners.find((r) => r.id === form.customerAccountId);
  const type = w.activityTypes.find((t) => t.id === form.activityTypeId);
  const entity = w.legalEntities.find((e) => e.id === account?.legalEntityId && e.status === "active") ?? w.legalEntities.find((e) => e.status === "active");
  const cof = parseNumber(form.cofundingPct);
  const gross = parseNumber(form.gross);
  if (principal === undefined || type === undefined) return { preview: null, error: "Choose a principal and an activity type." };
  if (entity === undefined) return { preview: null, error: "No active legal entity: add one under Organisation." };
  if (cof === null || cof < 0 || cof > 100) return { preview: null, error: "Co-funding must be 0 to 100%." };
  if (gross === null || gross <= 0) return { preview: null, error: "Enter a claimed amount above zero." };
  const fund = form.fund === "unknown" ? null : form.fund === "covers" ? { available: gross * 10, pipeline: 0 } : { available: 0, pipeline: 0 };
  const preview = postingSplit(
    {
      itemId: "sample", lines: [{ id: "line-1", amount: gross, classCode: form.taxClass }], cofundingPct: cof, activityTypeId: type.id, activityClass: type.activityClass, postingClass: type.postingClass,
      principal: { id: principal.id, originCountry: principal.originCountry, fundAccount: principal.fundAccount ?? null, taxApplicable: principal.taxApplicable },
      entity: { country: entity.country, defaultTaxClass: entity.defaultTaxClass }, customerCountry: account?.originCountry ?? entity.country, fund
    },
    w
  );
  return { preview, error: null };
}
