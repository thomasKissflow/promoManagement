// Configuration seed: approval rules for the three presets (design v2 §3.2), the approver directory over our
// fictional cast (§3.3) and one demo cover (PG Delegation). Amounts are in the entity currency.
import type { ApprovalPresetKey, ApprovalRule, Delegation, DirectoryRow, DirectoryRoleType, LevelMode, PositionKey, RuleProcess } from "@/domain/types";
import { at } from "./constants";

const FROM = at("2026-01-01");
const R: LevelMode = "required";
const F: LevelMode = "if_found";
const O: LevelMode = "off";

type RuleSpec = Partial<Omit<ApprovalRule, "id" | "name" | "preset" | "process" | "order" | "levelModes">>;

let order = 0;
function rule(id: string, preset: ApprovalPresetKey, process: RuleProcess, name: string, levelModes: ApprovalRule["levelModes"], spec: RuleSpec = {}): ApprovalRule {
  order += 10;
  return {
    id, name, preset, process, order,
    cofundingMin: 0, cofundingMax: 100, principalWorkspace: "any", amountMin: null, amountMax: null, utilisationMin: null,
    activityTypeId: null, customerGroup: null, accountTier: null, levelModes, fundsMode: "off", principalMode: "off",
    effectiveFrom: FROM, effectiveTo: null, status: "active", notes: "",
    ...spec
  };
}

/** "≠ 100" written with inclusive bounds. */
const BELOW_FULL = { cofundingMin: 0, cofundingMax: 99.99 };
const FULL = { cofundingMin: 100, cofundingMax: 100 };
const PRINCIPAL_STEP = { principalMode: "if_cofunding_and_workspace" } as const;

/** Re-approval after a finance change: R1–R2 if an approver of record exists, R3 below full funding or at full funding with no workspace, R4 below full funding. */
const reapproval = (preset: ApprovalPresetKey, p: string): ApprovalRule[] => [
  rule(`rule-${p}-reap-r12`, preset, "reapproval", "Re-approval: R1 and R2 when an approver of record exists", [F, F, O, O]),
  rule(`rule-${p}-reap-r3a`, preset, "reapproval", "Re-approval: R3 below full principal funding", [O, O, F, O], BELOW_FULL),
  rule(`rule-${p}-reap-r3b`, preset, "reapproval", "Re-approval: R3 at full funding when the principal has no workspace", [O, O, F, O], { ...FULL, principalWorkspace: "no" }),
  rule(`rule-${p}-reap-r4`, preset, "reapproval", "Re-approval: R4 below full principal funding", [O, O, O, F], BELOW_FULL)
];

const REFERENCE: ApprovalRule[] = [
  rule("rule-ref-act-base", "reference", "activity", "Levels 1–3 run if someone is found", [F, F, F, O], { ...PRINCIPAL_STEP, notes: "Reference level logic: no step routes on amount" }),
  rule("rule-ref-act-l4", "reference", "activity", "Level 4 runs if found, below full principal funding", [O, O, O, F], BELOW_FULL),
  rule("rule-ref-agr", "reference", "agreement", "Agreement levels 1–2 if found; principal always", [F, F, O, O], { principalMode: "always" }),
  ...reapproval("reference", "ref"),
  rule("rule-ref-retro", "reference", "retro", "Retroactive: no approval", [O, O, O, O], { notes: "Control gap in the reference process, kept only in this preset and labelled as such" })
];

const GOVERNED: ApprovalRule[] = [
  rule("rule-gov-act-base", "governed", "activity", "Levels 1–3 required", [R, R, R, O], PRINCIPAL_STEP),
  rule("rule-gov-act-l4-cofund", "governed", "activity", "Level 4 required below full principal funding", [O, O, O, R], BELOW_FULL),
  rule("rule-gov-act-l4-amount", "governed", "activity", "Level 4 required above 500,000", [O, O, O, R], { amountMin: 500_000.01 }),
  rule("rule-gov-act-funds", "governed", "activity", "Funds review at 90% envelope use after the plan", [O, O, O, O], { utilisationMin: 90, fundsMode: "required" }),
  rule("rule-gov-agr", "governed", "agreement", "Agreement levels 1–2 required; principal if workspace", [R, R, O, O], { principalMode: "if_workspace" }),
  ...reapproval("governed", "gov"),
  rule("rule-gov-retro", "governed", "retro", "Retroactive: levels 1 and 3 required, capped at the deduction", [R, O, R, O], PRINCIPAL_STEP)
];

const LEAN: ApprovalRule[] = [
  rule("rule-lean-act-funds", "lean", "activity", "Funds review always", [O, O, O, O], { fundsMode: "required", ...PRINCIPAL_STEP }),
  rule("rule-lean-act-l2", "lean", "activity", "Level 2 between 150,000 and 500,000", [O, R, O, O], { amountMin: 150_000, amountMax: 500_000 }),
  rule("rule-lean-act-l4-amount", "lean", "activity", "Level 4 above 500,000", [O, O, O, R], { amountMin: 500_000.01 }),
  rule("rule-lean-act-l4-strategic", "lean", "activity", "Level 4 for strategic accounts from 150,000", [O, O, O, R], { amountMin: 150_000, accountTier: "strategic" }),
  rule("rule-lean-act-shelf", "lean", "activity", "Shelf and category branding needs at least level 2", [O, R, O, O], { activityTypeId: "at-shelf-branding" }),
  rule("rule-lean-act-loyalty", "lean", "activity", "Loyalty needs at least level 2", [O, R, O, O], { activityTypeId: "at-loyalty" }),
  rule("rule-lean-agr", "lean", "agreement", "Agreement levels 1–2 required", [R, R, O, O]),
  rule("rule-lean-reap", "lean", "reapproval", "Re-approval by the approvers of record", [F, F, F, F]),
  rule("rule-lean-retro", "lean", "retro", "Retroactive: levels 1 and 3 required", [R, O, R, O], PRINCIPAL_STEP)
];

export const approvalRules: ApprovalRule[] = [...REFERENCE, ...GOVERNED, ...LEAN];

type DirRow = [n: number, position: PositionKey, roleType: DirectoryRoleType, personId: string, scope: Partial<Pick<DirectoryRow, "salesUnitId" | "principalId" | "customerGroup">>, priority?: number, notes?: string];

/**
 * About 20 rows over the cast. Central's key-account lead covers modern trade only, so the coverage report shows the
 * other Central customer groups as a gap; Hamad has left (his row stays and is ignored); Salma also backs up the
 * Sales Manager position everywhere, which the segregation-of-duties report flags against her North role.
 */
const DIR_ROWS: DirRow[] = [
  [1, "key_account_lead", "primary", "ps-farah", { salesUnitId: "su-central", customerGroup: "modern_trade" }],
  [2, "key_account_lead", "primary", "ps-yousef", { salesUnitId: "su-north" }],
  [3, "key_account_lead", "primary", "ps-meera", { salesUnitId: "su-south" }],
  [4, "key_account_lead", "primary", "ps-yousef", { salesUnitId: "su-south", principalId: "pr-verdalia" }, 100, "Verdalia accounts in the South stay with Yousef"],
  [5, "key_account_lead", "escalation", "ps-khalid", {}],
  [6, "sales_manager", "primary", "ps-khalid", { salesUnitId: "su-central" }],
  [7, "sales_manager", "primary", "ps-khalid", { salesUnitId: "su-north" }],
  [8, "sales_manager", "primary", "ps-grace", { salesUnitId: "su-south" }],
  [9, "sales_manager", "primary", "ps-salma", {}, 200, "Backup for every unit"],
  [10, "sales_manager", "escalation", "ps-nadia", {}],
  [11, "sales_unit_head", "primary", "ps-nadia", { salesUnitId: "su-central" }],
  [12, "sales_unit_head", "primary", "ps-salma", { salesUnitId: "su-north" }],
  [13, "sales_unit_head", "primary", "ps-hamad", { salesUnitId: "su-south" }, 100, "Left the company; kept for history"],
  [14, "sales_unit_head", "primary", "ps-salma", { salesUnitId: "su-south" }, 120],
  [15, "sales_unit_head", "escalation", "ps-tariq", {}],
  [16, "commercial_director", "primary", "ps-tariq", {}],
  [17, "commercial_director", "escalation", "ps-hessa", {}],
  [18, "finance_reviewer", "primary", "ps-mariam", {}],
  [19, "finance_reviewer", "primary", "ps-sara", { principalId: "pr-orchardline" }],
  [20, "posting_approver", "primary", "ps-arjun", {}],
  [21, "finance_controller", "primary", "ps-hessa", {}]
];

export const approverDirectory: DirectoryRow[] = DIR_ROWS.map(([n, position, roleType, personId, scope, priority, notes]) => {
  const key = `DIR-${String(n).padStart(2, "0")}`;
  return {
    id: key.toLowerCase(), key, processScope: "all", position, roleType, personId,
    legalEntityId: null, salesUnitId: scope.salesUnitId ?? null, principalId: scope.principalId ?? null, customerGroup: scope.customerGroup ?? null,
    outletClass: null, customerChain: null, customerAccountId: null,
    priority: priority ?? 100, effectiveFrom: FROM, effectiveTo: null, status: "active", source: "manual", notes: notes ?? ""
  };
});

/** One demo cover: Salma covers Nadia's Central Sales Unit Head approvals for ten days. */
export const delegations: Delegation[] = [
  {
    id: "dlg-01", fromPersonId: "ps-nadia", toPersonId: "ps-salma", kind: "cover", position: "sales_unit_head", salesUnitId: "su-central",
    startDate: at("2026-10-12"), endDate: at("2026-10-22"), reassignOpenTasks: true, status: "planned", appliedOn: null, revertedOn: null, log: []
  }
];
