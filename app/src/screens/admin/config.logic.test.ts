import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import {
  configChanges, copyRules, defaultPostingForm, defaultSimForm, directoryCsv, policyChanges, policyGroups, policyInput, policyValueText, presetDiff, recipientText, ruleConditions, rulesOf, runPosting,
  runSimulator, stageMapCsv, tabFrom, toCsv
} from "./config.logic";

const ASOF = "2026-09-24T09:00:00+04:00";
const fresh = () => buildSeedWorld();

describe("approval rules and presets", () => {
  it("states each seeded rule's conditions in words", () => {
    const w = fresh();
    const cond = (id: string) => ruleConditions(w.approvalRules.find((r) => r.id === id)!, w.activityTypes);
    expect(cond("rule-gov-act-base")).toEqual(["Always"]);
    expect(cond("rule-gov-act-l4-cofund")).toEqual(["Co-funding below 100%"]);
    expect(cond("rule-gov-act-l4-amount")).toEqual(["Amount above AED 500,000"]);
    expect(cond("rule-gov-act-funds")).toEqual(["Envelope use at least 90% after the plan"]);
    expect(cond("rule-lean-act-l2")).toEqual(["Amount from AED 150,000 to AED 500,000"]);
    expect(cond("rule-lean-act-l4-strategic")).toEqual(["Amount from AED 150,000", "Strategic accounts"]);
    expect(cond("rule-lean-act-shelf")).toEqual(["Type: Shelf / category branding"]);
    expect(cond("rule-gov-reap-r3b")).toEqual(["Principal funds 100%", "Principal has no workspace"]);
  });
  it("lists a preset's rules by process, then order", () => {
    const lean = rulesOf(fresh().approvalRules, "lean");
    expect(lean.map((r) => r.process)).toEqual(["activity", "activity", "activity", "activity", "activity", "activity", "agreement", "reapproval", "retro"]);
  });
  it("shows what switching Governed → Reference changes: both controls and every sample item", () => {
    const d = presetDiff(fresh(), "reference", ASOF);
    expect([d.from, d.to, d.ruleCounts]).toEqual(["governed", "reference", { from: 10, to: 8 }]);
    expect(d.controls.map((c) => [c.label, c.from, c.to])).toEqual([["When no approver is found", "Block submit", "Skip the level"], ["Segregation of duties", "Next candidate", "Off"]]);
    const large = d.scenarios.find((s) => s.scenario.key === "large")!;
    expect([large.from.text, large.to.text]).toEqual(["L1 Required · L2 Required · L3 Required · L4 Required · principal", "L1 If found · L2 If found · L3 If found · L4 Off · principal"]);
    expect(d.scenarios.find((s) => s.scenario.key === "retro")!.to.text).toBe("L1 Off · L2 Off · L3 Off · L4 Off");
    expect(d.changedCount).toBe(10);
  });
  it("keeps the controls for Governed → Lean and shows the amount tiers and the funds step", () => {
    const d = presetDiff(fresh(), "lean", ASOF);
    expect(d.controls.every((c) => !c.changed)).toBe(true);
    expect(d.scenarios.find((s) => s.scenario.key === "cofunded")!.to.text).toBe("L1 Off · L2 Required · L3 Off · L4 Off · funds review · principal");
    expect(d.scenarios.find((s) => s.scenario.key === "retro")!.changed).toBe(false);
    expect(d.changedCount).toBe(7);
  });
  it("says an empty Custom preset fails safe (every level required) until rules are copied in", () => {
    const w = fresh();
    expect(presetDiff(w, "custom", ASOF).scenarios[0].to.text).toBe("No rule: every level required (fail safe)");
    const copies = copyRules(w.approvalRules, "governed", "custom");
    expect(copies).toHaveLength(10);
    expect(copies.every((r) => r.preset === "custom" && !("id" in r))).toBe(true);
    expect(copies[0].notes).toBe("Copied from the Governed preset");
  });
});

describe("policy timers (dirty save)", () => {
  it("groups the keys, leaving the preset to the approval rules tab", () => {
    const g = policyGroups(fresh().policySettings);
    expect(g.map((x) => `${x.label} ${x.settings.length}`)).toEqual(["Timers 7", "Routing 7", "Cancellation 3", "Finance 8", "Agreements 3", "Notifications 1", "Imports 1"]);
  });
  it("shows each value in words", () => {
    const s = fresh().policySettings;
    const text = (key: string) => policyValueText(s.find((x) => x.key === key)!);
    expect([text("sla.approvalDays"), text("routing.noMatch"), text("retro.approvalLevels"), text("rebate.autoCreateLimit"), text("cancel.allowAfterProof")]).toEqual(["3 days", "Block submit", "Level 1, Level 3", "AED 150,000", "Off"]);
  });
  it("finds only real changes, parses them, and refuses a half day or an empty list", () => {
    const s = fresh().policySettings;
    const same = { "sla.approvalDays": "3", "routing.sod": policyInput("routing.sod", "next_candidate") };
    expect(policyChanges(s, same).changes).toEqual([]);
    const { changes, errors } = policyChanges(s, { "sla.approvalDays": "5", "cancel.allowAfterProof": true, "routing.escalationFallback": ["admin", "next_level"], "proof.graceDays": "2.5", "retro.approvalLevels": [] });
    expect(changes.map((c) => [c.key, c.value, c.from, c.to])).toEqual([
      ["sla.approvalDays", 5, "3 days", "5 days"],
      ["cancel.allowAfterProof", true, "Off", "On"],
      ["routing.escalationFallback", ["next_level", "admin"], "Next level's approver, Fallback position, Admin queue", "Next level's approver, Admin queue"]
    ]);
    expect(errors).toEqual({ "proof.graceDays": "Enter a whole number.", "retro.approvalLevels": "Choose at least one." });
  });
  it("never offers a locked key as a change", () => {
    expect(policyChanges(fresh().policySettings, { "settler.mayApprovePosting": true }).changes).toEqual([]);
  });
});

describe("the simulator and the posting preview", () => {
  it("routes the default sample (Verdalia at Dunefresh, AED 240,000) through the directory", () => {
    const w = fresh();
    const r = runSimulator(defaultSimForm(w, ASOF), w, ASOF).result!;
    expect(r.levels.map((l) => [l.label, l.status, l.approvers.map((a) => a.name).join()])).toEqual([
      ["Pending Key Account Lead approval", "assigned", "Yousef Karim"],
      ["Pending Sales Manager approval", "assigned", "Grace Mathew"],
      ["Pending Sales Unit Head approval", "assigned", "Salma Rashed"],
      ["Pending Commercial Director approval", "off", ""]
    ]);
  });
  it("shows Salma covering for Nadia inside the seeded cover window, and refuses bad numbers", () => {
    const w = fresh();
    const form = { ...defaultSimForm(w, ASOF), customerAccountId: "rp-palmgate", principalId: "pr-halden", asOfDay: "2026-10-15" };
    const l3 = runSimulator(form, w, ASOF).result!.levels[2];
    expect(l3.approvers.map((a) => [a.name, a.coveringForName])).toEqual([["Salma Rashed", "Nadia Khoury"]]);
    expect(runSimulator({ ...form, cofundingPct: "140", amount: "lots" }, w, ASOF).errors).toEqual({ cofundingPct: "Enter 0 to 100.", amount: "Enter an amount of zero or more." });
  });
  it("splits a sample claim into the four documents (Halden is foreign with a fund account: fund draw)", () => {
    const w = fresh();
    const { preview } = runPosting(defaultPostingForm(w), w);
    expect(preview?.status).toBe("ready");
    expect(preview?.totals).toEqual({ gross: 105_000, base: 100_000, tax: 5_000, recovery: 57_000, recoveryTax: 0, distributorShare: 40_000, marginAdjustment: 3_000 });
    expect(preview?.documents.map((d) => d.kind)).toEqual(["customer_credit_note", "principal_fund_draw", "distributor_share", "margin_adjustment"]);
    const short = runPosting({ ...defaultPostingForm(w), fund: "short" }, w).preview!;
    expect([short.fundCheck, short.method, short.documents[1].kind]).toEqual(["no", "debit_note", "principal_debit_note"]);
    expect(runPosting({ ...defaultPostingForm(w), gross: "0" }, w).error).toBe("Enter a claimed amount above zero.");
  });
});

describe("export, notifications, change log, tabs", () => {
  it("quotes CSV cells that need it", () => {
    expect(toCsv(["a", "b"], [["x, y", 'say "hi"'], [null, 3]])).toBe('a,b\r\n"x, y","say ""hi"""\r\n,3');
  });
  it("exports the directory with names and labels, one line per row", () => {
    const w = fresh();
    const lines = directoryCsv(w).split("\r\n");
    expect(lines).toHaveLength(w.approverDirectory.length + 1);
    expect(lines[1]).toBe("DIR-01,All,Key Account Lead,Primary,Farah Mansour,,Central,,Modern Trade / Key Account,,,,100,2026-01-01,,Active,Manual,");
    expect(stageMapCsv(w.stageMap).split("\r\n")[0]).toContain("Stage_Code");
  });
  it("names recipients in words", () => {
    expect([recipientText({ kind: "level_approvers", level: 2 }), recipientText({ kind: "principal_contacts", contactRole: "finance" }), recipientText({ kind: "role_queue", role: "claims" })]).toEqual(["Level 2 approvers", "Principal finance contacts", "Claims queue"]);
  });
  it("lists configuration and master writes only, newest first", () => {
    const w = fresh();
    w.activity.push(
      { id: "ACT-9001", at: "2026-09-24T10:00:00+04:00", actor: { kind: "human", personId: "ps-leena" }, action: "directoryRow.updated", recordRef: { kind: "directoryRow", id: "dir-01" }, summary: "Updated approver directory row DIR-01", note: null },
      { id: "ACT-9002", at: "2026-09-24T11:00:00+04:00", actor: { kind: "human", personId: "ps-leena" }, action: "retailPartner.updated", recordRef: { kind: "retailPartner", id: "rp-palmgate" }, summary: "Updated", note: null }
    );
    expect(configChanges(w).map((c) => [c.entry.id, c.area, c.who])).toEqual([["ACT-9002", "Customer account", "Leena Varghese"], ["ACT-9001", "Approver directory", "Leena Varghese"]]);
  });
  it("opens the rules tab for an unknown or missing tab", () => {
    expect([tabFrom("directory"), tabFrom("nope"), tabFrom(null)]).toEqual(["directory", "rules", "rules"]);
  });
});
