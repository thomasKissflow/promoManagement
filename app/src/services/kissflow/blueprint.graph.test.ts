// The T2.1 graph as the app reads it (blueprint.json, npm run kf:blueprint): every condition and goto evaluates, the
// step names and stage codes equal PG Stage Map's, the buttons are where TRADE-ACTIVITY.md says, and the forward map
// names exactly the trade-activity columns the process list must return, with values on their lists.
import { describe, expect, it } from "vitest";
import { ACTIVITY_STAGE_CODES } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { blueprintOf, buttonShown, evalCondition, gotoFrom, gotosOf, listItems, phaseOf, phases, stepByCode, stepDef } from "./blueprint";
import { TRADE_ACTIVITY_COLUMNS } from "./flows";
import { forwardWorld, isKfUsers, TRADE_ACTIVITY_FIELD_IDS } from "./forward";

describe("Kissflow conditions (AND / OR / NOT / ISBLANK / HAS)", () => {
  it("reads blanks as equal to nothing, users and multi-selects as Kissflow returns them", () => {
    expect(evalCondition('NOT(Activity_Cancelled = "Yes")', {})).toBe(true);
    expect(evalCondition('NOT(Activity_Cancelled = "Yes")', { Activity_Cancelled: "Yes" })).toBe(false);
    expect(evalCondition("NOT(ISBLANK(Level_1_Approver))", { Level_1_Approver: [] })).toBe(false);
    expect(evalCondition("NOT(ISBLANK(Level_1_Approver))", { Level_1_Approver: [{ _id: "Us1", Name: "x" }] })).toBe(true);
    expect(evalCondition('HAS(Finance_Decision, "Insufficient proof")', { Finance_Decision: ["Send to posting", "Insufficient proof"] })).toBe(true);
    expect(evalCondition('OR(HAS(Finance_Decision, "Claim change"), HAS(Finance_Decision, "Co-funding change"))', { Finance_Decision: ["Send to posting"] })).toBe(false);
    expect(evalCondition('AND(NOT(Activity_Cancelled = "Yes"), AND(SLA_Breached_L1 = "Yes", NOT(ISBLANK(Level_1_Approver))))', { SLA_Breached_L1: "Yes", Level_1_Approver: [{ _id: "Us1" }] })).toBe(true);
    expect(evalCondition("Authority_Required = 1", { Authority_Required: 1 })).toBe(true);
    expect(() => evalCondition("UNKNOWN(x)", {})).toThrow(/not supported/);
  });

  it("parses every step condition and goto of the published blueprint", () => {
    for (const flow of ["promotion", "claim", "claimPack", "envelopeRequest"] as const)
      for (const s of phases(flow).flat()) if (s.cond !== undefined) expect(() => evalCondition(s.cond as string, {}), `${flow} ${s.name}`).not.toThrow();
    expect(gotosOf("promotion").map((g) => [g.after, g.target])).toEqual([
      ["Returned by principal", "Approval level 1"], ["Approved", "Approval level 1"], ["Finance rework", "Finance review"], ["Dispute extra approval", "Principal acceptance"]
    ]);
    for (const g of gotosOf("promotion")) expect(() => evalCondition(g.cond, {})).not.toThrow();
  });
});

describe("the trade-activity graph (PG Promotion = PG Trade Activity)", () => {
  it("has one native step per stage code, named as PG Stage Map names it (ACT.ROUTE is not a step); Completed is the end", () => {
    const stageMap = buildSeedWorld().stageMap.filter((r) => r.process === "activity");
    for (const code of ACTIVITY_STAGE_CODES) {
      const row = stageMap.find((r) => r.stageCode === code);
      if (code === "ACT.ROUTE") expect(stepByCode("promotion", code)).toBeUndefined();
      else expect(stepByCode("promotion", code)?.name, code).toBe(row?.nativeStepName);
    }
    expect(phaseOf("promotion", "Closed")).toBe(phases("promotion").length - 1);
    expect(stepByCode("promotion", "ACT.DONE")?.name).toBe("Completed");
  });

  it("assigns the levels through their fields and skips a level whose field is blank", () => {
    expect(stepByCode("promotion", "ACT.L2")?.assignees).toEqual(["Level_2_Approver"]);
    expect(stepByCode("promotion", "ACT.L2_OD")?.assignees).toEqual(["Level_2_Approver", "Level_2_Escalation"]);
    const l2 = stepByCode("promotion", "ACT.L2");
    if (l2 === undefined) throw new Error("no level 2");
    const runs = (v: Record<string, unknown>) => evalCondition(l2.cond as string, v);
    expect([runs({ Level_2_Approver: [{ _id: "Us1" }] }), runs({ Level_2_Approver: [] }), runs({ Level_2_Approver: [{ _id: "Us1" }], Activity_Cancelled: "Yes" })]).toEqual([true, false, false]);
  });

  it("loops back to level 1 after a principal return only while the principal's dispute stands", () => {
    const ret = phaseOf("promotion", "Returned by principal");
    expect(gotoFrom("promotion", ret, { Principal_Approval_Required: "Yes", Principal_Decision: "Dispute" })).toBe(phaseOf("promotion", "Approval level 1"));
    expect(gotoFrom("promotion", ret, { Principal_Approval_Required: "Yes", Principal_Decision: "Approve" })).toBeNull();
  });

  it("shows Reject only at Cancelled and hides Withdraw from Approved on; send-back targets per step", () => {
    const steps = phases("promotion").flat().filter((s) => s.code !== undefined && s.code !== "ACT.DONE");
    expect(steps.filter((s) => buttonShown("promotion", s.name, "reject")).map((s) => s.code)).toEqual(["ACT.CANCELLED"]);
    const withdraw = steps.filter((s) => buttonShown("promotion", s.name, "withdraw")).map((s) => s.code);
    expect(withdraw).toEqual(["ACT.REQ", "ACT.UPLOAD", "ACT.PRE", "ACT.FUNDS", "ACT.L1", "ACT.L1_OD", "ACT.L2", "ACT.L2_OD", "ACT.L3", "ACT.L3_OD", "ACT.L4", "ACT.L4_OD", "ACT.PRINCIPAL", "ACT.PRINCIPAL_RET"]);
    expect(stepDef("promotion", "Approval level 3")?.sendBack).toEqual(["Approval level 1", "Approval level 2", "Request", "Bulk upload"]);
    expect(stepDef("promotion", "Principal approval")?.sendBack).toEqual([]);
    // The legacy flows keep Kissflow's defaults.
    expect(buttonShown("claim", "Validation", "reject")).toBe(true);
  });
});

describe("the forward map on the trade activity", () => {
  it("names exactly the trade-activity columns the process list returns, each a field of the blueprint", () => {
    expect([...TRADE_ACTIVITY_COLUMNS].sort()).toEqual([...TRADE_ACTIVITY_FIELD_IDS].sort());
    const fields = blueprintOf("promotion").fields;
    expect(TRADE_ACTIVITY_COLUMNS.filter((f) => fields[f] === undefined)).toEqual([]);
  });

  it("writes only list items Kissflow has (an off-list value would be cleared silently, P9) and users as person ids", () => {
    const rows = forwardWorld(buildSeedWorld()).filter((r) => r.flow === "promotion" || r.flow === "promotionLine");
    const off: string[] = [];
    for (const r of rows)
      for (const [f, v] of Object.entries(r.fields)) {
        const items = listItems(r.flow, f);
        if (items === null) continue;
        for (const x of Array.isArray(v) ? v : [v]) if (typeof x === "string" && !items.includes(x)) off.push(`${r.key} ${f} ${x}`);
      }
    expect(off).toEqual([]);
    const rh = rows.find((r) => r.flow === "promotion" && r.key === "PRM-2026-0157");
    expect(rh?.fields.Level_2_Approver).toEqual({ $users: ["ps-grace"], single: false });
    expect(isKfUsers(rh?.fields.Level_2_Escalation)).toBe(true);
    expect(rh?.fields).toMatchObject({ Stage_Code: "ACT.L2", Funds_Review_Required: "Yes", Claim_Source: "Execution", Activity_Type: { $ref: { flow: "activityType", key: "at-in-store" } } });
  });
});
