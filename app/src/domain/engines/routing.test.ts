import { describe, expect, it } from "vitest";
import type { DirectoryRow, DirectoryScope, PolicyKey, PolicyValues } from "@/domain/types";
import { buildSeedConfig } from "@/seed/config";
import { buildSeedWorld } from "@/seed/world";
import { scopeForAccount, type SimulatorData } from "./configChecks";
import { approvalLevels, resolveApprovers, routeItem, routingDrift, routingHash, verifyRouting, type RoutingItem, type RoutingResult } from "./routing";

const ASOF = "2026-09-24T09:00:00+04:00";

function fresh(): SimulatorData {
  return { ...buildSeedConfig(), ...buildSeedWorld() };
}
function setPolicy<K extends PolicyKey>(d: SimulatorData, key: K, value: PolicyValues[K]): SimulatorData {
  const row = d.policySettings.find((s) => s.key === key);
  if (row === undefined) throw new Error(`no policy row ${key}`);
  row.value = value;
  return d;
}
function account(d: SimulatorData, id: string) {
  return d.retailPartners.find((r) => r.id === id);
}
/** A trade activity at an account for a principal (defaults: Palmgate × Halden, 60% co-funded, AED 420,000). */
function item(d: SimulatorData, over: Partial<Omit<RoutingItem, "scope">> & { account?: string; principal?: string; scope?: Partial<DirectoryScope> } = {}): RoutingItem {
  const { account: acc = "rp-palmgate", principal = "pr-halden", scope, ...rest } = over;
  return {
    id: "ACT-TEST", process: "activity", initiatorId: "ps-rania", activityTypeId: "at-off-shelf", accountTier: account(d, acc)?.tier ?? null, cofundingPct: 60, amount: 420_000,
    utilisationPct: 70, principalWorkspace: true, ...rest, scope: { ...scopeForAccount(account(d, acc), { principalId: principal }), ...scope }
  };
}
const names = (r: RoutingResult) => r.levels.map((l) => (l.status === "assigned" ? l.approvers.map((a) => a.name).join(" + ") : l.status));
const row = (over: Partial<DirectoryRow> & Pick<DirectoryRow, "id" | "position" | "personId">): DirectoryRow => ({
  key: over.id.toUpperCase(), processScope: "all", roleType: "primary", legalEntityId: null, salesUnitId: null, principalId: null, customerGroup: null, outletClass: null,
  customerChain: null, customerAccountId: null, priority: 100, effectiveFrom: "2026-01-01T00:00:00+04:00", effectiveTo: null, status: "active", source: "manual", notes: "", ...over
});

describe("approvalLevels: which levels run (§3.2, strictest mode wins)", () => {
  const d = fresh();
  const plan = (preset: "reference" | "governed" | "lean", over: Parameters<typeof item>[1] = {}) => approvalLevels(d.approvalRules, item(d, over), { preset, asOf: ASOF, stageMap: d.stageMap });
  const modes = (p: ReturnType<typeof plan>) => p.levels.map((l) => l.mode);

  it("Governed: levels 1–3 required; level 4 below full principal funding; the principal step when co-funded with a workspace", () => {
    const p = plan("governed");
    expect(modes(p)).toEqual(["required", "required", "required", "required"]);
    expect(p.matchedRuleIds).toEqual(["rule-gov-act-base", "rule-gov-act-l4-cofund"]);
    expect(p.levels[3].ruleIds).toEqual(["rule-gov-act-l4-cofund"]);
    expect(p.funds.mode).toBe("off");
    expect(p.principal).toMatchObject({ mode: "if_cofunding_and_workspace", runs: true });
  });
  it("Governed: level 4 is off at 100% co-funding up to 500,000 and required just above", () => {
    expect(modes(plan("governed", { cofundingPct: 100, amount: 500_000 }))[3]).toBe("off");
    expect(plan("governed", { cofundingPct: 100, amount: 500_000.01 }).levels[3]).toEqual({ level: 4, mode: "required", ruleIds: ["rule-gov-act-l4-amount"] });
    expect(modes(plan("governed", { cofundingPct: 99.99, amount: 1 }))[3]).toBe("required");
  });
  it("compares co-funding at 2 decimals, so a value between 99.99 and 100 always lands on one side of \"≠ 100\"", () => {
    expect(plan("governed", { cofundingPct: 99.994, amount: 1 }).levels[3]).toMatchObject({ mode: "required", ruleIds: ["rule-gov-act-l4-cofund"] });
    expect(modes(plan("governed", { cofundingPct: 99.996, amount: 1 }))[3]).toBe("off");
    expect(modes(plan("reference", { cofundingPct: 99.994 }))[3]).toBe("if_found");
    expect(plan("reference", { cofundingPct: 99.996 }).matchedRuleIds).toEqual(["rule-ref-act-base"]);
  });
  it("Governed: funds review from 90% envelope use after the plan, not below and not without an envelope", () => {
    expect(plan("governed", { utilisationPct: 90 }).funds).toEqual({ mode: "required", ruleIds: ["rule-gov-act-funds"] });
    expect(plan("governed", { utilisationPct: 89.9 }).funds.mode).toBe("off");
    expect(plan("governed", { utilisationPct: null }).funds.mode).toBe("off");
  });
  it("Reference exact: levels 1–3 if found; level 4 if found below 100% co-funding (at 99.99 and 0) and off at 100; no amount rule, no funds step", () => {
    expect(modes(plan("reference", { cofundingPct: 100, amount: 9_000_000 }))).toEqual(["if_found", "if_found", "if_found", "off"]);
    expect(modes(plan("reference", { cofundingPct: 99.99 }))[3]).toBe("if_found");
    const zero = plan("reference", { cofundingPct: 0, utilisationPct: 120 });
    expect(modes(zero)[3]).toBe("if_found");
    expect(zero.funds.mode).toBe("off");
    expect(zero.principal.runs).toBe(false);
  });
  it("Lean: funds always; level 2 from 150,000 to 500,000; level 4 above 500,000 or for strategic accounts", () => {
    expect(modes(plan("lean", { account: "rp-dunefresh", amount: 100_000, activityTypeId: "at-flyer" }))).toEqual(["off", "off", "off", "off"]);
    expect(plan("lean", { account: "rp-dunefresh", amount: 100_000 }).funds.mode).toBe("required");
    expect(modes(plan("lean", { account: "rp-dunefresh", amount: 300_000 }))).toEqual(["off", "required", "off", "off"]);
    expect(modes(plan("lean", { account: "rp-dunefresh", amount: 600_000 }))).toEqual(["off", "off", "off", "required"]);
    expect(modes(plan("lean", { account: "rp-palmgate", amount: 150_000 }))).toEqual(["off", "required", "off", "required"]);
  });
  it("Lean: the strictest matching row wins, so a small shelf-branding activity still needs level 2", () => {
    const p = plan("lean", { account: "rp-souqline", amount: 40_000, activityTypeId: "at-shelf-branding" });
    expect(modes(p)).toEqual(["off", "required", "off", "off"]);
    expect(p.levels[1].ruleIds).toEqual(["rule-lean-act-shelf"]);
    expect(p.matchedRuleIds).toEqual(["rule-lean-act-funds", "rule-lean-act-shelf"]);
  });
  it("re-approval: R1–R2 if found; R3 below full funding or at full funding with no workspace; R4 below full funding", () => {
    const re = (over: Parameters<typeof item>[1]) => modes(plan("governed", { process: "reapproval", ...over }));
    expect(re({ cofundingPct: 100, principalWorkspace: true })).toEqual(["if_found", "if_found", "off", "off"]);
    expect(re({ cofundingPct: 100, principalWorkspace: false })).toEqual(["if_found", "if_found", "if_found", "off"]);
    expect(re({ cofundingPct: 99.99 })).toEqual(["if_found", "if_found", "if_found", "if_found"]);
  });
  it("retroactive: Governed requires levels 1 and 3; Reference runs no approval (the labelled control gap)", () => {
    expect(modes(plan("governed", { process: "retro" }))).toEqual(["required", "off", "required", "off"]);
    expect(modes(plan("reference", { process: "retro" }))).toEqual(["off", "off", "off", "off"]);
  });
  it("agreements: Governed requires levels 1–2 and the principal when it has a workspace, whatever the co-funding", () => {
    const p = plan("governed", { process: "agreement", cofundingPct: 0 });
    expect(modes(p)).toEqual(["required", "required", "off", "off"]);
    expect(p.principal).toMatchObject({ mode: "if_workspace", runs: true });
    expect(plan("governed", { process: "agreement", principalWorkspace: false }).principal.runs).toBe(false);
  });
  it("fails safe when no rule matches: every level the process has is required", () => {
    const p = approvalLevels(d.approvalRules, item(d, { process: "agreement" }), { preset: "custom", asOf: ASOF, stageMap: d.stageMap });
    expect(p.noRuleMatched).toBe(true);
    expect(modes(p)).toEqual(["required", "required", "off", "off"]);
  });
  it("ignores retired rules and rules not yet effective", () => {
    const rules = d.approvalRules.map((r) => (r.id === "rule-gov-act-l4-cofund" ? { ...r, status: "retired" as const } : r));
    expect(approvalLevels(rules, item(d), { preset: "governed", asOf: ASOF }).levels[3].mode).toBe("off");
    expect(approvalLevels(d.approvalRules, item(d), { preset: "governed", asOf: "2025-12-31T09:00:00+04:00" }).noRuleMatched).toBe(true);
  });
});

describe("routeItem on the seed directory (Governed)", () => {
  it("routes each account to four distinct people, with escalation for each level", () => {
    const d = fresh();
    expect(names(routeItem(item(d), d, ASOF))).toEqual(["Farah Mansour", "Khalid Nasser", "Nadia Khoury", "Tariq Al Mansoori"]);
    expect(names(routeItem(item(d, { account: "rp-souqline" }), d, ASOF))).toEqual(["Yousef Karim", "Khalid Nasser", "Salma Rashed", "Tariq Al Mansoori"]);
    const r = routeItem(item(d), d, ASOF);
    expect(r.blocked).toBe(false);
    expect(r.levels.map((l) => [l.stageCode, l.escalation?.source, l.escalation?.approvers.map((a) => a.personId)])).toEqual([
      ["ACT.L1", "next_level", ["ps-khalid"]], ["ACT.L2", "next_level", ["ps-nadia"]], ["ACT.L3", "next_level", ["ps-tariq"]], ["ACT.L4", "directory", ["ps-hessa"]]
    ]);
    expect(r.levels[0].label).toBe("Pending Key Account Lead approval");
  });
  it("prefers the most specific row: Verdalia in the South goes to Yousef (2 scope columns) over Meera (1)", () => {
    const d = fresh();
    const r = routeItem(item(d, { account: "rp-dunefresh", principal: "pr-verdalia" }), d, ASOF);
    expect(r.levels[0]).toMatchObject({ status: "assigned", rowIds: ["dir-04"] });
    expect(routeItem(item(d, { account: "rp-dunefresh", principal: "pr-halden" }), d, ASOF).levels[0].rowIds).toEqual(["dir-03"]);
  });
  it("treats a blank scope column as All: the catch-all Commercial Director matches every scope", () => {
    const d = fresh();
    for (const acc of ["rp-palmgate", "rp-dunefresh", "rp-souqline"]) expect(routeItem(item(d, { account: acc }), d, ASOF).levels[3].rowIds).toEqual(["dir-16"]);
  });
  it("ignores a row whose person has left, so the next row wins (the empty-row case)", () => {
    const d = fresh();
    const l3 = routeItem(item(d, { account: "rp-dunefresh" }), d, ASOF).levels[2];
    expect(l3).toMatchObject({ status: "assigned", rowIds: ["dir-14"] });
    expect(l3.explanation).toContain("DIR-13 ignored: Hamad Al Ketbi has left.");
  });
  it("breaks a specificity tie on the lowest Priority, and a full tie makes joint approvers", () => {
    const d = fresh();
    d.approverDirectory.push(row({ id: "dir-90", position: "sales_unit_head", personId: "ps-salma", salesUnitId: "su-central", priority: 50 }));
    expect(routeItem(item(d), d, ASOF).levels[2].approvers.map((a) => a.personId)).toEqual(["ps-salma"]);
    d.approverDirectory[d.approverDirectory.length - 1].priority = 100;
    const l3 = routeItem(item(d), d, ASOF).levels[2];
    expect(l3.approvers.map((a) => a.personId)).toEqual(["ps-nadia", "ps-salma"]);
    expect(l3.explanation[l3.explanation.length - 1]).toContain("jointly (any one may approve)");
  });
  it("blocks submit for a scope the directory does not cover, naming the gap", () => {
    const d = fresh();
    const r = routeItem(item(d, { scope: { customerGroup: "food_service" } }), d, ASOF);
    expect(r.blocked).toBe(true);
    expect(r.blockReasons).toEqual(["Key Account Lead for Central: no directory row matches. Submit is blocked."]);
    expect(r.levels.map((l) => l.status)).toEqual(["blocked", "assigned", "assigned", "assigned"]);
  });
});

describe("segregation of duties on PG Person identity (D36)", () => {
  it("skips the initiator; if that empties the level, routing.noMatch applies", () => {
    const d = fresh();
    const r = routeItem(item(d, { initiatorId: "ps-farah" }), d, ASOF);
    expect(r.levels[0].status).toBe("blocked");
    expect(r.blockReasons[0]).toBe("Key Account Lead for Central: the only candidate, Farah Mansour, is the initiator. Submit is blocked.");
  });
  it("takes the next candidate when someone already approves at an earlier level, and blocks when none is left", () => {
    const d = fresh();
    d.approverDirectory.push(row({ id: "dir-91", position: "key_account_lead", personId: "ps-khalid", salesUnitId: "su-north", principalId: "pr-halden" }));
    const r = routeItem(item(d, { account: "rp-souqline" }), d, ASOF);
    expect(names(r)).toEqual(["Khalid Nasser", "Salma Rashed", "blocked", "Tariq Al Mansoori"]);
    expect(r.levels[1].explanation[0]).toBe("Khalid Nasser (DIR-07) skipped: already approves at level 1.");
    expect(r.blockReasons).toEqual(["Sales Unit Head for North: the only candidate, Salma Rashed, already approves at level 2. Submit is blocked."]);
  });
  it("compares people, not Kissflow users: one presenter account behind every person blocks nothing", () => {
    const d = fresh();
    for (const p of d.people) p.kissflowUserId = "kf-presenter";
    const r = routeItem(item(d), d, ASOF);
    expect(r.blocked).toBe(false);
    expect(new Set(r.levels.flatMap((l) => l.approvers.map((a) => a.personId))).size).toBe(4);
    expect(r.levels[0].approvers[0].kissflowUserId).toBe("kf-presenter");
  });
  it("is off under routing.sod = off: the initiator and one person at two levels are allowed", () => {
    const d = setPolicy(fresh(), "routing.sod", "off");
    d.approverDirectory.push(row({ id: "dir-91", position: "key_account_lead", personId: "ps-khalid", salesUnitId: "su-north", principalId: "pr-halden" }));
    expect(names(routeItem(item(d, { account: "rp-souqline" }), d, ASOF)).slice(0, 2)).toEqual(["Khalid Nasser", "Khalid Nasser"]);
    expect(names(routeItem(item(d, { initiatorId: "ps-farah" }), d, ASOF))[0]).toBe("Farah Mansour");
  });
});

describe("no match: Block, Fallback, Skip (D33) and If found", () => {
  const gap = { scope: { customerGroup: "food_service" as const } };
  it("Fallback resolves the fallback position; segregation of duties then pushes the gap to that position's own level", () => {
    const d = setPolicy(fresh(), "routing.noMatch", "fallback");
    const r = routeItem(item(d, gap), d, ASOF);
    expect(r.levels[0]).toMatchObject({ status: "assigned", source: "fallback_position" });
    expect(r.levels[0].approvers.map((a) => a.personId)).toEqual(["ps-nadia"]);
    expect(r.levels[2].status).toBe("blocked");
    expect(r.blockReasons[0]).toContain("Sales Unit Head for Central: the only candidate, Nadia Khoury, already approves at level 1");
  });
  it("Skip skips the level with a warning and does not block", () => {
    const d = setPolicy(fresh(), "routing.noMatch", "skip");
    const r = routeItem(item(d, gap), d, ASOF);
    expect(r.blocked).toBe(false);
    expect(r.levels[0].status).toBe("skipped");
    expect(r.warnings).toEqual(["Key Account Lead for Central: no directory row matches. Skipped with a warning (no-match rule: Skip)."]);
  });
  it("If found skips quietly whatever routing.noMatch says (Reference preset)", () => {
    const d = setPolicy(fresh(), "routing.preset", "reference");
    const r = routeItem(item(d, gap), d, ASOF);
    expect(r.levels[0]).toMatchObject({ mode: "if_found", status: "skipped" });
    expect(r.blocked).toBe(false);
    expect(r.warnings).toEqual([]);
  });
});

describe("delegation (§3.3 step 4)", () => {
  it("replaces the absent person inside the cover window, for the filtered position and unit only", () => {
    const d = fresh();
    const during = routeItem(item(d), d, "2026-10-15T10:00:00+04:00");
    expect(during.levels[2].approvers[0]).toMatchObject({ personId: "ps-salma", coveringForId: "ps-nadia", coveringForName: "Nadia Khoury", rowId: "dir-11" });
    expect(during.explanation).toContain("Level 3 · Sales Unit Head: Salma Rashed covering for Nadia Khoury (DIR-11, 1 scope match, priority 100).");
    expect(during.levels[1].escalation?.approvers.map((a) => a.personId)).toEqual(["ps-nadia"]);
    expect(routeItem(item(d), d, "2026-10-22T18:00:00+04:00").levels[2].approvers[0].personId).toBe("ps-salma");
    expect(routeItem(item(d), d, "2026-10-23T08:00:00+04:00").levels[2].approvers[0].personId).toBe("ps-nadia");
    expect(routeItem(item(d, { account: "rp-souqline" }), d, "2026-10-15T10:00:00+04:00").levels[2].approvers[0].coveringForId).toBeNull();
  });
  it("does not apply a cancelled cover", () => {
    const d = fresh();
    d.delegations[0].status = "cancelled";
    expect(routeItem(item(d), d, "2026-10-15T10:00:00+04:00").levels[2].approvers[0].personId).toBe("ps-nadia");
  });
  it("applies segregation of duties to the delegate: a delegate who is the initiator is skipped", () => {
    const d = fresh();
    const r = routeItem(item(d, { initiatorId: "ps-salma" }), d, "2026-10-15T10:00:00+04:00");
    expect(r.levels[2].status).toBe("blocked");
    expect(r.blockReasons[0]).toBe("Sales Unit Head for Central: the only candidate, Salma Rashed, is the initiator. Submit is blocked.");
  });
});

describe("escalation fallback chain (§3.3 step 7)", () => {
  const retire = (d: SimulatorData, ...keys: string[]) => d.approverDirectory.forEach((r) => (keys.includes(r.key) ? (r.status = "retired") : undefined));
  it("falls to the next level's approver when no escalation row matches", () => {
    const d = fresh();
    retire(d, "DIR-05");
    expect(routeItem(item(d), d, ASOF).levels[0].escalation).toMatchObject({ source: "next_level", approvers: [{ personId: "ps-khalid" }] });
  });
  it("then to the fallback position, then to the Admin queue", () => {
    const d = fresh();
    retire(d, "DIR-17");
    // The default fallback (Sales Unit Head) is Nadia, who approves level 3 of this item: segregation of duties skips her.
    expect(routeItem(item(d), d, ASOF).levels[3].escalation).toMatchObject({ source: "admin", approvers: [] });
    setPolicy(d, "routing.fallbackPosition", "finance_controller");
    const l4 = routeItem(item(d), d, ASOF).levels[3].escalation;
    expect(l4).toMatchObject({ source: "fallback_position", approvers: [{ personId: "ps-hessa" }] });
    setPolicy(d, "routing.escalationFallback", ["next_level", "admin"]);
    expect(routeItem(item(d), d, ASOF).levels[3].escalation).toMatchObject({ source: "admin", approvers: [] });
    setPolicy(d, "routing.escalationFallback", ["next_level"]);
    expect(routeItem(item(d), d, ASOF).levels[3].escalation?.source).toBe("none");
  });
  it("applies segregation of duties to escalation rows: on the Central seed each escalation row holds the next level, so the chain decides", () => {
    const d = fresh();
    const r = routeItem(item(d), d, ASOF);
    // Khalid (DIR-05) escalates level 1 but approves level 2; Nadia (DIR-10) escalates level 2 but approves level 3; Tariq (DIR-15) escalates level 3 but approves level 4.
    expect(r.levels.slice(0, 3).map((l) => l.escalation?.explanation[0])).toEqual([
      "Khalid Nasser (DIR-05) skipped: already approves at level 2.",
      "Nadia Khoury (DIR-10) skipped: already approves at level 3.",
      "Tariq Al Mansoori (DIR-15) skipped: already approves at level 4."
    ]);
    expect(r.levels[0].escalation?.explanation).toContain("No eligible escalation row for level 1: Khalid Nasser already approves at level 2.");
    expect(r.levels[0].escalation?.explanation).toContain("Escalation falls to level 2: Khalid Nasser.");
    // An escalation row for someone with no other level on the item wins over the chain.
    d.approverDirectory.push(row({ id: "dir-93", position: "key_account_lead", roleType: "escalation", personId: "ps-salma", salesUnitId: "su-central", priority: 50 }));
    expect(routeItem(item(d), d, ASOF).levels[0].escalation).toMatchObject({ source: "directory", approvers: [{ personId: "ps-salma" }], rowIds: ["dir-93"] });
    // With segregation of duties off (the Reference controls), the escalation row applies as written.
    const off = setPolicy(fresh(), "routing.sod", "off");
    expect(routeItem(item(off), off, ASOF).levels[0].escalation).toMatchObject({ source: "directory", approvers: [{ personId: "ps-khalid" }] });
  });
  it("never escalates back to the level's own approver", () => {
    const d = fresh();
    d.approverDirectory.push(row({ id: "dir-92", position: "commercial_director", roleType: "escalation", personId: "ps-tariq", priority: 10 }));
    expect(routeItem(item(d), d, ASOF).levels[3].escalation?.approvers.map((a) => a.personId)).toEqual(["ps-hessa"]);
  });
  it("adds no overdue twins to agreements or re-approval", () => {
    const d = fresh();
    expect(routeItem(item(d, { process: "agreement" }), d, ASOF).levels.every((l) => l.escalation === null)).toBe(true);
  });
});

describe("other processes", () => {
  it("agreements route levels 1–2 to the Sales Unit Head and the Commercial Director", () => {
    const d = fresh();
    const r = routeItem(item(d, { process: "agreement" }), d, ASOF);
    expect(r.levels.map((l) => [l.stageCode, l.position, l.approvers.map((a) => a.personId)])).toEqual([
      ["AGR.L1", "sales_unit_head", ["ps-nadia"]], ["AGR.L2", "commercial_director", ["ps-tariq"]]
    ]);
  });
  it("re-approval goes to the approvers of record, skipping levels without one", () => {
    const d = fresh();
    const record = { 1: ["ps-farah"], 3: ["ps-nadia"], 4: ["ps-tariq"] };
    const full = routeItem(item(d, { process: "reapproval", cofundingPct: 100, approversOfRecord: record }), d, ASOF);
    expect(full.levels.map((l) => l.status)).toEqual(["assigned", "skipped", "off", "off"]);
    expect(full.levels[0]).toMatchObject({ source: "approvers_of_record", approvers: [{ personId: "ps-farah", rowId: null }] });
    const partial = routeItem(item(d, { process: "reapproval", cofundingPct: 50, approversOfRecord: record }), d, ASOF);
    expect(partial.levels.map((l) => l.status)).toEqual(["assigned", "skipped", "assigned", "assigned"]);
  });
  it("retroactive activities resolve levels 1 and 3 from the directory (Governed)", () => {
    const d = fresh();
    expect(names(routeItem(item(d, { process: "retro" }), d, ASOF))).toEqual(["Farah Mansour", "off", "Nadia Khoury", "off"]);
  });
});

describe("the §3.3 worked example, de-identified and replayed on fictional data", () => {
  // Same shape as the reference matrix rows: a specific level-1 row and a level-2 row for one person, catch-alls for a
  // second person at levels 1–4, a level-3 row whose person has left, and two all-blank level-4 rows ordered by Priority.
  function example(): SimulatorData {
    const d = fresh();
    d.delegations = [];
    d.approverDirectory = [
      row({ id: "r02", position: "key_account_lead", personId: "ps-grace", salesUnitId: "su-south", principalId: "pr-halden", customerGroup: "modern_trade", priority: 20 }),
      row({ id: "r06", position: "sales_manager", personId: "ps-grace", principalId: "pr-halden", customerGroup: "modern_trade", priority: 60 }),
      row({ id: "r09", position: "sales_unit_head", personId: "ps-hamad", salesUnitId: "su-south", priority: 90 }),
      row({ id: "r10", position: "commercial_director", personId: "ps-tariq", priority: 100 }),
      row({ id: "r15", position: "key_account_lead", personId: "ps-salma", priority: 150 }),
      row({ id: "r16", position: "sales_manager", personId: "ps-salma", priority: 160 }),
      row({ id: "r17", position: "sales_unit_head", personId: "ps-salma", priority: 170 }),
      row({ id: "r18", position: "commercial_director", personId: "ps-salma", priority: 180 })
    ];
    return d;
  }
  const scope = { account: "rp-dunefresh", principal: "pr-halden", cofundingPct: 50 };

  it("Governed: L1 from the specific row; L2 moves to the catch-all; L3 blocks; L4 by Priority", () => {
    const d = example();
    const r = routeItem(item(d, scope), d, ASOF);
    expect(r.levels.map((l) => [l.status, l.rowIds])).toEqual([["assigned", ["r02"]], ["assigned", ["r16"]], ["blocked", []], ["assigned", ["r10"]]]);
    expect(r.blockReasons).toEqual(["Sales Unit Head for South: the only candidate, Salma Rashed, already approves at level 2. Submit is blocked."]);
    expect(r.levels[2].explanation).toContain("R09 ignored: Hamad Al Ketbi has left.");
  });
  it("Reference: no segregation of duties (L1 = L2), and the left person's row is ignored where the reference would skip", () => {
    const d = setPolicy(setPolicy(setPolicy(example(), "routing.preset", "reference"), "routing.noMatch", "skip"), "routing.sod", "off");
    const r = routeItem(item(d, scope), d, ASOF);
    expect(r.levels.map((l) => l.rowIds)).toEqual([["r02"], ["r06"], ["r17"], ["r10"]]);
    expect(names(r)).toEqual(["Grace Mathew", "Grace Mathew", "Salma Rashed", "Tariq Al Mansoori"]);
  });
});

describe("resolveApprovers directly", () => {
  it("reports the position, rows and specificity it used", () => {
    const d = fresh();
    const r = resolveApprovers({ item: item(d, { account: "rp-dunefresh", principal: "pr-verdalia" }), level: 1, roleType: "primary", asOf: ASOF }, d);
    expect(r).toMatchObject({ found: true, position: "key_account_lead", rowIds: ["dir-04"], specificity: 2, priority: 100 });
  });
  it("respects Process_Scope and effective dates", () => {
    const d = fresh();
    for (const r of d.approverDirectory) if (r.position === "key_account_lead") r.processScope = "agreement";
    expect(resolveApprovers({ item: item(d), level: 1, roleType: "primary", asOf: ASOF }, d).found).toBe(false);
    const e = fresh();
    e.approverDirectory.find((r) => r.key === "DIR-01")!.effectiveTo = "2026-09-23T00:00:00+04:00";
    expect(resolveApprovers({ item: item(e), level: 1, roleType: "primary", asOf: ASOF }, e).found).toBe(false);
  });
});

describe("routing hash and integrity check", () => {
  it("is stable whatever the order of rules and directory rows", () => {
    const d = fresh();
    const a = routeItem(item(d), d, ASOF);
    const e = fresh();
    e.approverDirectory.reverse();
    e.approvalRules.reverse();
    const b = routeItem(item(e), e, ASOF);
    expect(b.hash).toBe(a.hash);
    expect(a.hash).toMatch(/^[0-9a-f]{8}$/);
    expect(routingHash(a.snapshot)).toBe(a.hash);
  });
  it("changes when a person, the scope or the rules change", () => {
    const d = fresh();
    const a = routeItem(item(d), d, ASOF);
    expect(routeItem(item(d), d, "2026-10-15T10:00:00+04:00").hash).not.toBe(a.hash);
    expect(routeItem(item(d, { principal: "pr-verdalia" }), d, ASOF).hash).not.toBe(a.hash);
    expect(routeItem(item(d, { cofundingPct: 100 }), d, ASOF).hash).not.toBe(a.hash);
  });
  it("detects tampered approver fields and a tampered routing record", () => {
    const d = fresh();
    const r = routeItem(item(d), d, ASOF);
    const fields = { 1: ["ps-farah"], 2: ["ps-khalid"], 3: ["ps-nadia"], 4: ["ps-tariq"] };
    expect(verifyRouting(r.snapshot, r.hash, fields)).toEqual([]);
    expect(verifyRouting(r.snapshot, r.hash, { ...fields, 2: ["ps-omar"] })).toEqual(["Level 2 approvers differ from the routing record."]);
    const forged = { ...r.snapshot, levels: r.snapshot.levels.map((l) => (l.level === 2 ? { ...l, personIds: ["ps-omar"] } : l)) };
    expect(verifyRouting(forged, r.hash, { ...fields, 2: ["ps-omar"] })).toEqual(["Routing_JSON does not match its hash."]);
  });
  it("re-resolution shows drift after a directory edit (the hash alone is not tamper evidence)", () => {
    const d = fresh();
    const r = routeItem(item(d), d, ASOF);
    d.approverDirectory.find((x) => x.key === "DIR-06")!.personId = "ps-grace";
    expect(routingDrift(r.snapshot, routeItem(item(d), d, ASOF))).toEqual([2]);
  });
});
