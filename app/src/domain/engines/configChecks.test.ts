import { describe, expect, it } from "vitest";
import type { Delegation, DirectoryRow } from "@/domain/types";
import { buildSeedConfig } from "@/seed/config";
import { buildSeedWorld } from "@/seed/world";
import {
  approvalRuleIssues, catchAllReport, coverageReport, delegationIssues, directoryIssues, directoryRowIssues, levelsNeeded, postingRuleIssues, simulateRouting, sodReport, stageMapIssues,
  type SimulatorData
} from "./configChecks";

const ASOF = "2026-09-24T09:00:00+04:00";
const fresh = (): SimulatorData => ({ ...buildSeedConfig(), ...buildSeedWorld() });
const row = (over: Partial<DirectoryRow> & Pick<DirectoryRow, "id" | "position" | "personId">): DirectoryRow => ({
  key: over.id.toUpperCase(), processScope: "all", roleType: "primary", legalEntityId: null, salesUnitId: null, principalId: null, customerGroup: null, outletClass: null,
  customerChain: null, customerAccountId: null, priority: 100, effectiveFrom: "2026-01-01T00:00:00+04:00", effectiveTo: null, status: "active", source: "manual", notes: "", ...over
});

describe("directory validation (§3.3, on save)", () => {
  it("flags only the row whose person has left in the seed, and does not call the replacement shadowed", () => {
    const d = fresh();
    expect(directoryIssues(d.approverDirectory, d.people)).toEqual([
      { level: "warning", code: "person_inactive", rowId: "dir-13", message: "DIR-13: Hamad Al Ketbi has left; the row is ignored at resolution." }
    ]);
  });
  it("warns that a same-scope row with a higher Priority never wins, and notes joint approvers at the same Priority", () => {
    const d = fresh();
    const shadowed = row({ id: "dir-80", position: "sales_unit_head", personId: "ps-salma", salesUnitId: "su-central", priority: 150 });
    expect(directoryRowIssues(shadowed, d.approverDirectory, d.people)).toEqual([
      { level: "warning", code: "shadowed", rowId: "dir-80", message: "DIR-80 is shadowed by DIR-11 (priority 100 beats 150) and never wins." }
    ]);
    const joint = { ...shadowed, priority: 100 };
    expect(directoryRowIssues(joint, d.approverDirectory, d.people)).toEqual([{ level: "info", code: "joint", rowId: "dir-80", message: "DIR-80 and DIR-11 are joint approvers: any one may approve." }]);
  });
  it("refuses a duplicate row, a position outside the list, a missing person and reversed dates", () => {
    const d = fresh();
    const dup = { ...d.approverDirectory[0], id: "dir-81", key: "DIR-81" };
    expect(directoryRowIssues(dup, d.approverDirectory, d.people).map((i) => i.code)).toEqual(["duplicate"]);
    const bad = row({ id: "dir-82", position: "regional_boss" as DirectoryRow["position"], personId: "ps-nobody", effectiveTo: "2025-01-01T00:00:00+04:00" });
    expect(directoryRowIssues(bad, d.approverDirectory, d.people).map((i) => i.code)).toEqual(["position_unknown", "person_missing", "dates"]);
  });
});

describe("delegation validation (§3.3)", () => {
  const d = fresh();
  const cover = (over: Partial<Delegation>): Delegation => ({ ...d.delegations[0], id: "dlg-99", ...over });
  it("accepts the seeded cover and an open-ended handover", () => {
    expect(delegationIssues(d.delegations[0], d.delegations, d.approverDirectory, d.people)).toEqual([]);
    expect(delegationIssues(cover({ kind: "handover", fromPersonId: "ps-meera", toPersonId: "ps-farah", position: null, salesUnitId: null, endDate: null }), d.delegations, d.approverDirectory, d.people)).toEqual([]);
  });
  it("refuses From = To, reversed dates, an open-ended cover and an inactive delegate", () => {
    const codes = (x: Delegation) => delegationIssues(x, d.delegations, d.approverDirectory, d.people).map((i) => i.code);
    expect(codes(cover({ toPersonId: "ps-nadia", startDate: "2026-11-01T00:00:00+04:00", endDate: "2026-11-02T00:00:00+04:00" }))).toEqual(["same_person"]);
    expect(codes(cover({ startDate: "2026-12-10T00:00:00+04:00", endDate: "2026-12-01T00:00:00+04:00" }))).toEqual(["dates"]);
    expect(codes(cover({ endDate: null, startDate: "2027-01-01T00:00:00+04:00" }))).toEqual(["open_cover"]);
    expect(codes(cover({ toPersonId: "ps-hamad", startDate: "2027-01-01T00:00:00+04:00", endDate: "2027-01-05T00:00:00+04:00" }))).toEqual(["to_inactive"]);
  });
  it("refuses a cover for someone who holds nothing inside the filter", () => {
    const x = cover({ fromPersonId: "ps-arjun", toPersonId: "ps-hessa", position: "sales_unit_head", startDate: "2027-01-01T00:00:00+04:00", endDate: "2027-01-05T00:00:00+04:00" });
    expect(delegationIssues(x, d.delegations, d.approverDirectory, d.people)).toEqual([
      { level: "error", code: "from_holds_nothing", rowId: "dlg-99", message: "Arjun Menon holds no active directory row inside this filter." }
    ]);
  });
  it("refuses an overlapping cover for the same person and position (one set of cover fields would be overwritten)", () => {
    const x = cover({ toPersonId: "ps-tariq", startDate: "2026-10-20T00:00:00+04:00", endDate: "2026-10-30T00:00:00+04:00" });
    expect(delegationIssues(x, d.delegations, d.approverDirectory, d.people).map((i) => i.message)).toEqual(["Overlaps cover dlg-01 for Nadia Khoury: one cover per person and position at a time."]);
    const after = cover({ toPersonId: "ps-tariq", startDate: "2026-10-23T00:00:00+04:00", endDate: "2026-10-30T00:00:00+04:00" });
    expect(delegationIssues(after, d.delegations, d.approverDirectory, d.people)).toEqual([]);
  });
});

describe("coverage report: the simulator in batch (§3.3)", () => {
  it("checks 3 units × 3 principals × 4 customer groups at the 4 Governed levels and finds the Central gap", () => {
    const r = coverageReport(fresh(), ASOF);
    expect([r.preset, r.combos, r.rows.length, r.gaps.length]).toEqual(["governed", 36, 144, 9]);
    expect(new Set(r.gaps.map((g) => `${g.salesUnitId}/${g.level}/${g.position}`))).toEqual(new Set(["su-central/1/key_account_lead"]));
    expect(new Set(r.gaps.map((g) => g.customerGroup))).toEqual(new Set(["traditional_trade", "food_service", "e_commerce"]));
    expect(r.gaps[0].reason).toBe("Key Account Lead for Central: no directory row matches");
  });
  it("closes the gap when a catch-all row is added", () => {
    const d = fresh();
    d.approverDirectory.push(row({ id: "dir-83", position: "key_account_lead", personId: "ps-meera", priority: 200 }));
    expect(coverageReport(d, ASOF).gaps).toEqual([]);
  });
  it("applies segregation of duties down the chain, so a fallback position can move the gap to its own level", () => {
    const d = fresh();
    d.policySettings.find((s) => s.key === "routing.noMatch")!.value = "fallback";
    const r = coverageReport(d, ASOF);
    const central = r.rows.filter((x) => x.salesUnitId === "su-central" && x.customerGroup === "food_service" && x.principalId === "pr-halden");
    expect(central.map((x) => [x.level, x.status, x.viaFallback, x.approvers.map((a) => a.personId)])).toEqual([
      [1, "covered", true, ["ps-nadia"]], [2, "covered", false, ["ps-khalid"]], [3, "gap", false, []], [4, "covered", false, ["ps-tariq"]]
    ]);
    expect(central[2].reason).toBe("Sales Unit Head for Central: the only candidate, Nadia Khoury, already approves at level 1");
    expect(central.map((x) => x.movedFromLevel)).toEqual([null, null, 1, null]);
    expect(r.gaps.every((g) => g.movedFromLevel === 1)).toBe(true);
    expect(coverageReport(fresh(), ASOF).gaps.every((g) => g.movedFromLevel === null)).toBe(true);
  });
  it("checks only the levels the active preset can require (Lean: 2 and 4, so no gap)", () => {
    const d = fresh();
    d.policySettings.find((s) => s.key === "routing.preset")!.value = "lean";
    expect(levelsNeeded(d.approvalRules, "lean", "activity")).toEqual([2, 4]);
    const r = coverageReport(d, ASOF);
    expect([r.rows.length, r.gaps.length]).toEqual([72, 0]);
  });
});

describe("segregation-of-duties and catch-all reports (§3.3)", () => {
  it("flags Salma, who backs up Sales Manager everywhere and heads two units", () => {
    const d = fresh();
    expect(sodReport(d.approverDirectory, d.people)).toEqual([
      { personId: "ps-salma", name: "Salma Rashed", positions: ["sales_manager", "sales_unit_head"], rowIds: ["dir-09", "dir-12", "dir-14"], message: "Salma Rashed holds Sales Manager and Sales Unit Head in overlapping scopes (DIR-09, DIR-12, DIR-14)." }
    ]);
  });
  it("ignores positions in disjoint scopes and escalation rows", () => {
    const d = fresh();
    d.approverDirectory.push(row({ id: "dir-84", position: "sales_unit_head", personId: "ps-grace", salesUnitId: "su-north" }));
    expect(sodReport(d.approverDirectory, d.people).map((f) => f.personId)).toEqual(["ps-salma"]);
    d.approverDirectory.push(row({ id: "dir-85", position: "sales_unit_head", personId: "ps-khalid", salesUnitId: "su-north", priority: 300 }));
    expect(sodReport(d.approverDirectory, d.people).map((f) => f.personId)).toEqual(["ps-khalid", "ps-salma"]);
  });
  it("lists wildcard-only rows per position and flags two at the same Priority as a tie", () => {
    const d = fresh();
    const report = catchAllReport(d.approverDirectory, d.people);
    expect(report).toHaveLength(9);
    expect(report.some((e) => e.tie)).toBe(false);
    d.approverDirectory.push(row({ id: "dir-86", position: "commercial_director", personId: "ps-hessa" }));
    const cd = catchAllReport(d.approverDirectory, d.people).find((e) => e.position === "commercial_director" && e.roleType === "primary");
    expect(cd).toMatchObject({ tie: true, rowIds: ["dir-16", "dir-86"], message: "Commercial Director: catch-alls DIR-16, DIR-86 tie at priority 100; they act as joint approvers." });
  });
});

describe("stage map, approval rule and posting rule validators", () => {
  it("passes the seed and catches duplicates, broken twins, levels without a position and two stages for a level", () => {
    const c = buildSeedConfig();
    expect(stageMapIssues(c.stageMap)).toEqual([]);
    const bad = structuredClone(c.stageMap);
    bad.find((s) => s.stageCode === "ACT.EXEC")!.stageCode = "ACT.FIN";
    bad.find((s) => s.stageCode === "ACT.L1_OD")!.overdueTwinOf = "ACT.L0";
    bad.find((s) => s.stageCode === "ACT.L2")!.position = null;
    bad.find((s) => s.stageCode === "ACT.R1")!.approvalLevel = 3;
    bad.find((s) => s.stageCode === "ACT.R1")!.position = "sales_unit_head";
    expect(stageMapIssues(bad).map((i) => i.code)).toEqual(["duplicate_code", "twin_target", "level_position", "level_twice"]);
  });
  it("passes the seed rules and catches bad bounds and an unknown activity type", () => {
    const c = buildSeedConfig();
    expect(approvalRuleIssues(c.approvalRules, c.activityTypes)).toEqual([]);
    const bad = [{ ...c.approvalRules[0], cofundingMin: 50, cofundingMax: 20, amountMin: 10, amountMax: 5, activityTypeId: "at-gone" }];
    expect(approvalRuleIssues(bad, c.activityTypes).map((i) => i.code)).toEqual(["cofunding", "amount", "activity_type"]);
  });
  it("flags the seed's one NA-differs-from-NO principal tax case for review, and nothing else", () => {
    const c = buildSeedConfig();
    expect(postingRuleIssues(c.postingRules, c.taxClasses)).toEqual([
      { level: "info", code: "na_differs_from_no", rowId: "prl-tax-ae-foreign-discount-na", message: "AE × foreign × discount: fund check NA gives TX-NONE but NO gives TX-STD. Review." }
    ]);
  });
  it("flags an untaxed code that calculates tax, a duplicate key and a missing recovery combination", () => {
    const c = buildSeedConfig();
    const rules = structuredClone(c.postingRules);
    Object.assign(rules.find((r) => r.id === "prl-tax-ae-local-service-yes")!, { taxCode: "TX-ZERO", taxCalculated: true });
    rules.push({ ...rules[0], id: "prl-copy" });
    rules.find((r) => r.id === "prl-rec-local-service-na")!.status = "retired";
    expect(postingRuleIssues(rules, c.taxClasses).map((i) => i.code).sort()).toEqual(["duplicate_key", "na_differs_from_no", "recovery_missing", "untaxed_calculates"]);
  });
});

describe("who would approve this? (the simulator)", () => {
  it("takes the scope from the account and explains each level by name", () => {
    const r = simulateRouting({ initiatorId: "ps-omar", principalId: "pr-verdalia", customerAccountId: "rp-dunefresh", cofundingPct: 100, amount: 240_000 }, fresh(), ASOF);
    expect(r.levels.map((l) => l.approvers.map((a) => a.name).join())).toEqual(["Yousef Karim", "Grace Mathew", "Salma Rashed", ""]);
    expect(r.explanation).toEqual([
      "1 governed rule matches: Levels 1–3 required.",
      "Level 1 · Key Account Lead: Yousef Karim (DIR-04, 2 scope matches, priority 100).",
      "Escalation for level 1: Khalid Nasser.",
      "Level 2 · Sales Manager: Grace Mathew (DIR-08, 1 scope match, priority 100).",
      "Escalation for level 2: Nadia Khoury.",
      "Level 3 · Sales Unit Head: Salma Rashed (DIR-14, 1 scope match, priority 120).",
      "Escalation for level 3: Tariq Al Mansoori.",
      "Level 4 · Commercial Director: off under the rules.",
      "Principal approval runs."
    ]);
  });
  it("lets the admin try a scope by hand, and shows the gap before anyone submits", () => {
    const r = simulateRouting({ initiatorId: "ps-rania", principalId: "pr-halden", salesUnitId: "su-central", customerGroup: "e_commerce", cofundingPct: 40, amount: 80_000 }, fresh(), ASOF);
    expect(r.blocked).toBe(true);
    expect(r.blockReasons).toEqual(["Key Account Lead for Central: no directory row matches. Submit is blocked."]);
    expect(r.snapshot.scope.legalEntityId).toBe("le-main");
  });
});
