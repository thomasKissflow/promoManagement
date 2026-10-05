import { describe, expect, it } from "vitest";
import { CONFIG_COLLECTION_KEYS, CONFIG_POLICY_DEFAULTS, DISPUTE_STATUSES, POSITIONS, type ConfigWorld, type DisputeReason, type World } from "@/domain/types";
import { buildSeedConfig } from "./config";
import { configIntegrityErrors } from "./integrity";
import { buildSeedWorld } from "./world";

function errorsAfter(edit: (c: ConfigWorld, w: World) => void): string[] {
  const c = buildSeedConfig();
  const w = buildSeedWorld();
  edit(c, w);
  return configIntegrityErrors(c, w);
}
const tokens = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("configuration seed integrity", () => {
  it("resolves every reference, has unique ids and keys, and canonical dates", () => {
    expect(configIntegrityErrors(buildSeedConfig(), buildSeedWorld())).toEqual([]);
  });
  it("catches dangling references across config and World", () => {
    expect(errorsAfter((c) => (c.approverDirectory[0].personId = "ps-nobody"))).toEqual(["directory row dir-01 points to people/ps-nobody, which does not exist"]);
    expect(errorsAfter((c) => (c.delegations[0].salesUnitId = "su-west"))).toEqual(["delegation dlg-01 points to salesUnits/su-west, which does not exist"]);
    expect(errorsAfter((_c, w) => (w.retailPartners[0].salesUnitId = "su-west"))).toEqual(["partner rp-palmgate points to salesUnits/su-west, which does not exist"]);
    expect(errorsAfter((c) => (c.principalMargins[0].principalId = "pr-gone"))).toEqual(["margin pm-halden-promotion points to principals/pr-gone, which does not exist"]);
    expect(errorsAfter((c) => (c.approvalRules[0].activityTypeId = "at-gone"))).toEqual(["approval rule rule-ref-act-base points to activityTypes/at-gone, which does not exist"]);
  });
  it("catches duplicate business keys, broken twins, unknown positions and policy keys", () => {
    expect(errorsAfter((c) => (c.stageMap[1].stageCode = "ACT.REQ"))).toEqual(["stage code ACT.REQ appears twice"]);
    expect(errorsAfter((c) => (c.stageMap.find((s) => s.stageCode === "ACT.L2_OD")!.overdueTwinOf = "ACT.L9"))).toEqual(["stage ACT.L2_OD is the overdue twin of ACT.L9, which does not exist"]);
    expect(errorsAfter((c) => ((c.approverDirectory[0] as { position: string }).position = "nkam"))).toEqual(["directory row dir-01 has position nkam, which is not in the position list"]);
    expect(errorsAfter((c) => ((c.policySettings[0] as { key: string }).key = "x.unknown"))).toEqual(["policy pol-routing-preset has unknown key x.unknown"]);
    expect(errorsAfter((c) => (c.disputeRoutes[1].reason = "missing_evidence"))).toEqual(["dispute reason missing_evidence appears twice"]);
    expect(errorsAfter((c) => (c.legalEntities[0].defaultTaxClass = "reduced"))).toEqual(["legal entity le-main default tax class reduced has no AE rate"]);
  });
  it("catches a non-canonical date in a config row", () => {
    expect(errorsAfter((c) => (c.delegations[0].startDate = "2026-10-12"))).toEqual(["delegations/dlg-01.startDate is not a canonical Dubai date (2026-10-12)"]);
  });
  it("hands out fresh copies", () => {
    const a = buildSeedConfig();
    a.approverDirectory[0].personId = "changed";
    expect(buildSeedConfig().approverDirectory[0].personId).toBe("ps-farah");
  });
});

describe("configuration seed content (design v2 §3.2–3.8)", () => {
  const c = buildSeedConfig();
  it("fills every collection except the notification outbox", () => {
    for (const k of CONFIG_COLLECTION_KEYS) if (k !== "notificationLog") expect(c[k].length, k).toBeGreaterThan(0);
    expect(c.notificationLog).toEqual([]);
  });
  it("ships one entity, three sales units and four AE tax classes", () => {
    expect(c.legalEntities.map((e) => [e.country, e.currency, e.defaultTaxClass])).toEqual([["AE", "AED", "standard"]]);
    expect(c.salesUnits.map((u) => u.name)).toEqual(["North", "Central", "South"]);
    expect(c.taxClasses.map((t) => [t.classCode, t.ratePct])).toEqual([["standard", 5], ["zero", 0], ["exempt", 0], ["out_of_scope", 0]]);
  });
  it("ships twelve promotion sub-types (loyalty and agreement inactive) and an inactive returns class", () => {
    const promo = c.activityTypes.filter((t) => t.activityClass === "promotion");
    expect(promo).toHaveLength(12);
    expect(promo.filter((t) => t.status === "retired").map((t) => t.name)).toEqual(["Loyalty", "Agreement"]);
    expect(c.activityTypes.filter((t) => t.activityClass === "returns").every((t) => t.status === "retired")).toBe(true);
    expect(c.activityTypes.find((t) => t.id === "at-off-shelf")).toMatchObject({ postingClass: "service", proofRule: "photo" });
  });
  it("ships the three presets: Reference 8 rules, Governed 10, Lean 9, and Governed is active", () => {
    const count = (p: string) => c.approvalRules.filter((r) => r.preset === p).length;
    expect([count("reference"), count("governed"), count("lean"), count("custom")]).toEqual([8, 10, 9, 0]);
    expect(c.policySettings.find((s) => s.key === "routing.preset")?.value).toBe("governed");
    expect(c.approvalRules.find((r) => r.id === "rule-ref-retro")).toMatchObject({ levelModes: ["off", "off", "off", "off"], notes: expect.stringContaining("Control gap") });
  });
  it("ships about 20 directory rows over the fictional cast, one person per row, positions from the list", () => {
    expect(c.approverDirectory).toHaveLength(21);
    const positions = new Set(c.approverDirectory.map((r) => r.position));
    expect([...positions].sort()).toEqual(POSITIONS.map((p) => p.key).sort());
    expect(c.approverDirectory.filter((r) => r.roleType === "escalation")).toHaveLength(4);
    expect(c.delegations).toHaveLength(1);
  });
  it("maps every stage code of §2.4 and §3.4: 41 activity, 9 agreement, 4 rebate, 2 change, 7 deduction", () => {
    const by = (p: string) => c.stageMap.filter((s) => s.process === p).length;
    expect([by("activity"), by("agreement"), by("rebate_settlement"), by("change_request"), by("deduction")]).toEqual([41, 9, 4, 2, 7]);
    const twins = c.stageMap.filter((s) => s.overdueTwinOf !== null);
    expect(twins.map((s) => `${s.stageCode}→${s.overdueTwinOf}`)).toEqual(["ACT.L1_OD→ACT.L1", "ACT.L2_OD→ACT.L2", "ACT.L3_OD→ACT.L3", "ACT.L4_OD→ACT.L4"]);
    const levels = c.stageMap.filter((s) => s.process === "activity" && s.approvalLevel !== null && s.overdueTwinOf === null).map((s) => s.position);
    expect(levels).toEqual(["key_account_lead", "sales_manager", "sales_unit_head", "commercial_director"]);
    expect(c.stageMap.filter((s) => s.process === "agreement" && s.approvalLevel !== null).map((s) => s.position)).toEqual(["sales_unit_head", "commercial_director"]);
    expect(c.stageMap.find((s) => s.stageCode === "ACT.ROUTE")?.nativeStepName).toBeNull();
    expect(c.stageMap.find((s) => s.stageCode === "ACT.CANCELLED")).toMatchObject({ openClosed: "cancelled", spineStage: "cancelled" });
    expect(c.stageMap.find((s) => s.stageCode === "ACT.PRINCIPAL_RET")?.cancelPhase).toBe("pre_approval");
    expect(c.stageMap.find((s) => s.stageCode === "ACT.APPROVED")?.cancelPhase).toBe("post_approval");
  });
  it("keeps native step names neutral: approval levels are numbered, not titled", () => {
    expect(c.stageMap.find((s) => s.stageCode === "ACT.L1")).toMatchObject({ nativeStepName: "Approval level 1", label: "Pending Key Account Lead approval" });
    expect(c.stageMap.find((s) => s.stageCode === "ACT.L3_OD")?.nativeStepName).toBe("Approval level 3 – overdue");
  });
  it("ships the posting rules in the reference shape: 12 recovery, 12 principal tax, 2 customer document", () => {
    const kinds = (k: string) => c.postingRules.filter((r) => r.kind === k);
    expect([kinds("recovery").length, kinds("principal_tax").length, kinds("customer_document").length]).toEqual([12, 12, 2]);
    expect(kinds("recovery").filter((r) => r.method === "fund_draw").map((r) => r.id)).toEqual(["prl-rec-foreign-discount-yes", "prl-rec-foreign-service-yes"]);
    expect(kinds("principal_tax").filter((r) => r.taxCalculated === false).map((r) => r.id)).toEqual([
      "prl-tax-ae-foreign-discount-na", "prl-tax-ae-foreign-discount-yes", "prl-tax-ae-foreign-service-yes"
    ]);
  });
  it("uses only neutral placeholder finance codes, never a customer's", () => {
    expect(new Set(c.postingRules.map((r) => r.documentType).filter((x) => x !== null))).toEqual(new Set(["PDN", "FDR", "CCN"]));
    expect(new Set([...c.postingRules.map((r) => r.postingKey), ...c.glAccounts.map((g) => g.postingKey)].filter((x) => x !== null))).toEqual(new Set(["DR", "CR"]));
    for (const code of [...c.postingRules.map((r) => r.taxCode), ...c.glAccounts.map((g) => g.taxCode), ...c.taxClasses.map((t) => t.taxCode)]) if (code !== null) expect(code).toMatch(/^TX-[A-Z]+$/);
    for (const g of c.glAccounts) expect(g.account).toMatch(/^GL-\d{4}$/);
  });
  it("ships 22 notification rules, one per event, with matching tokens in English and Arabic", () => {
    expect(c.notificationRules).toHaveLength(22);
    expect(new Set(c.notificationRules.map((r) => r.event)).size).toBe(22);
    for (const r of c.notificationRules) {
      expect(r.recipients.length, r.code).toBeGreaterThan(0);
      expect(r.subjectAr.length > 0 && r.bodyAr.length > 0, r.code).toBe(true);
      expect(tokens(r.subjectAr + r.bodyAr), r.code).toEqual(tokens(r.subjectEn + r.bodyEn));
    }
  });
  it("ships 8 dispute routes covering the legacy reasons: pricing to the initiator, evidence to level 3, over-claims need extra approval", () => {
    expect(c.disputeRoutes).toHaveLength(8);
    const legacy: DisputeReason[] = ["missing_evidence", "duplicate", "over_claim", "price_mismatch", "not_in_plan"];
    for (const r of legacy) expect(c.disputeRoutes.some((d) => d.reason === r), r).toBe(true);
    expect(c.disputeRoutes.filter((d) => d.routeTo !== "finance").map((d) => `${d.reason}:${d.routeTo}`)).toEqual(["missing_evidence:level_3", "price_mismatch:initiator"]);
    expect(c.disputeRoutes.filter((d) => d.requiresExtraApproval).map((d) => d.reason)).toEqual(["over_claim"]);
    expect(DISPUTE_STATUSES).toHaveLength(5);
  });
  it("has one policy row per key with the §3.6 defaults; timers are flagged as assumptions; posting approval stays human", () => {
    expect(c.policySettings.map((s) => s.key).sort()).toEqual(Object.keys(CONFIG_POLICY_DEFAULTS).sort());
    const v = Object.fromEntries(c.policySettings.map((s) => [s.key, s.value]));
    expect([v["sla.approvalDays"], v["proof.graceDays"], v["deduction.claimWindowDays"], v["draft.retireAfterDays"], v["change.windowDays"]]).toEqual([3, 5, 14, 7, 15]);
    expect([v["routing.noMatch"], v["routing.fallbackPosition"], v["routing.sod"]]).toEqual(["block", "sales_unit_head", "next_candidate"]);
    expect(c.policySettings.filter((s) => s.assumption).map((s) => s.key).sort()).toEqual(["change.windowDays", "deduction.claimWindowDays", "draft.retireAfterDays", "proof.graceDays", "sla.approvalDays"]);
    expect(c.policySettings.find((s) => s.key === "settler.mayApprovePosting")).toMatchObject({ value: false, locked: true });
  });
});

describe("rebase master fields (design v2 §3.7)", () => {
  const w = buildSeedWorld();
  it("has one Foreign principal with a fund account; the others are Local with none", () => {
    expect(w.principals.map((p) => [p.id, p.originCountry, p.fundAccount ?? null])).toEqual([["pr-halden", "GB", "FND-1001"], ["pr-orchardline", "AE", null], ["pr-verdalia", "AE", null]]);
    expect(w.principals.every((p) => p.workspaceAccess === true && p.checkpoint === "post_approval")).toBe(true);
  });
  it("gives each account a sales unit, customer group and outlet class; one chain has a settlement account", () => {
    expect(w.retailPartners.map((r) => [r.id, r.salesUnitId, r.customerGroup, r.outletClass, r.settlementAccount])).toEqual([
      ["rp-palmgate", "su-central", "modern_trade", "hypermarket", "STA-2001"],
      ["rp-dunefresh", "su-south", "modern_trade", "supermarket", null],
      ["rp-souqline", "su-north", "traditional_trade", "wholesale", null]
    ]);
  });
  it("adds the level approvers as fictional people; one has left; legacy approver levels are unchanged", () => {
    expect(w.people.filter((p) => p.status === "left").map((p) => p.id)).toEqual(["ps-hamad"]);
    expect(w.people.filter((p) => p.approverLevel > 0).map((p) => [p.id, p.approverLevel])).toEqual([["ps-tariq", 2], ["ps-nadia", 1]]);
    expect(w.people.find((p) => p.id === "ps-claire")?.contactRole).toBe("finance");
  });
});
