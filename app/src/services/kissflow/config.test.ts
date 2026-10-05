// The configuration layer on Kissflow (rebase T1.3): the forward map and the reader round-trip every configuration
// collection and the rebase master fields, every value written is an item of its Kissflow list (an off-list value is
// silently cleared live, probe P9), and the services' configuration writes land as list items, retire by status and
// never delete.
import { describe, expect, it } from "vitest";
import { CONFIG_COLLECTION_KEYS, CONFIG_ID_FROM_KEY, CONFIG_LABELS, type World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { buildSeedWorld } from "@/seed/world";
import { kissflowFactory } from "../factories";
import { hasField, listItems } from "./blueprint";
import { createFakeKissflow } from "./fakeTransport";
import { FLOW_LIST, FLOWS, type FlowKey } from "./flows";
import { createFixtureTransport } from "./transport-fixture";
import { forwardWorld } from "./forward";
import { hydrate, noSeriesCache } from "./hydrate";
import { persistChange } from "./writer";
import { RECORD_TYPE, V } from "./vocab";

const seed = buildSeedWorld();
const byId = <T extends { id: string }>(xs: readonly T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));

async function seededAndRead(): Promise<{ world: World; warnings: string[] }> {
  const fake = createFakeKissflow({ d22Applied: true });
  fake.seedWorld(buildSeedWorld());
  return hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
}

describe("the configuration flows: forward map and reader", () => {
  it("round-trip every configuration collection and the rebase master fields exactly, with no warnings", async () => {
    const h = await seededAndRead();
    expect(h.warnings).toEqual([]);
    for (const k of CONFIG_COLLECTION_KEYS) expect(byId(h.world[k] as Array<{ id: string }>), k).toEqual(byId(seed[k] as Array<{ id: string }>));
    for (const k of ["principals", "retailPartners", "brands", "people", "authorityRules", "policies", "agentPolicies"] as const) expect(byId(h.world[k] as Array<{ id: string }>), k).toEqual(byId(seed[k] as Array<{ id: string }>));
    // A SKU reads back keyed by its code (inverse RECONSTRUCTED: the seed's internal SKU id is not stored).
    const sku = (xs: World["skus"]) => [...xs].map(({ id: _id, ...rest }) => rest).sort((a, b) => a.code.localeCompare(b.code));
    expect(sku(h.world.skus)).toEqual(sku(seed.skus));
    expect(integrityErrors(h.world)).toEqual([]);
  });

  it("keep the keys fixed in code fixed, and read a blank required effective-from as in effect from the start (both with a warning)", async () => {
    const fake = createFakeKissflow({ d22Applied: true });
    fake.seedWorld(buildSeedWorld());
    const rows = Object.fromEntries(FLOW_LIST.map((f) => [f.id, fake.rows(f.key).map((r) => ({ ...r }))]));
    // Native edits: unlock and flip the posting-approval switch, blank a rule's and a directory row's effective-from.
    const pol = rows[FLOWS.policy.id]!.find((r) => r.Policy_Key === "settler.mayApprovePosting")!;
    Object.assign(pol, { Is_Locked: false, Value_JSON: "true" });
    const rule = rows[FLOWS.authorityMatrix.id]!.find((r) => typeof r.Rule_Name === "string" && r.Rule_Name.startsWith("rule-gov-act-l4-amount"))!;
    rule.Effective_From = null;
    const dir = rows[FLOWS.approverDirectory.id]!.find((r) => r.Directory_Key === "DIR-16")!;
    dir.Effective_From = "";
    const h = await hydrate(createFixtureTransport(rows), { offsetMs: 0, cache: noSeriesCache });
    expect(h.world.policySettings.find((p) => p.key === "settler.mayApprovePosting")).toMatchObject({ value: false, locked: true });
    expect(h.world.approvalRules.find((r) => r.id === "rule-gov-act-l4-amount")?.effectiveFrom).toBe("2000-01-01T00:00:00+04:00");
    expect(h.world.approverDirectory.find((r) => r.id === "dir-16")?.effectiveFrom).toBe("2000-01-01T00:00:00+04:00");
    expect(h.warnings).toEqual([
      "PG Authority Matrix approval rule rule-gov-act-l4-amount: no effective-from date; read as in effect from the start",
      "PG Approver Directory dir-16: no effective-from date; read as in effect from the start",
      "PG Policy settler.mayApprovePosting: fixed in code; the stored value is ignored"
    ]);
  });

  it("write only fields the flows have, and only items of each field's list", () => {
    const off: string[] = [];
    for (const row of forwardWorld(buildSeedWorld())) {
      for (const [f, v] of Object.entries(row.fields)) {
        if (!hasField(row.flow, f)) off.push(`${FLOWS[row.flow].name}.${f}: not a field`);
        const items = listItems(row.flow, f);
        if (items !== null) for (const x of Array.isArray(v) ? v : [v]) if (typeof x === "string" && !items.includes(x)) off.push(`${FLOWS[row.flow].name}.${f}: "${x}" is not in its list`);
      }
    }
    expect(off).toEqual([]);
  });

  it("use labels that are exactly the Kissflow list items, so a list change in either place fails here", () => {
    const C = CONFIG_LABELS;
    const pairs: Array<[Record<string, string>, FlowKey, string]> = [
      [C.configStatus, "legalEntity", "Config_Status"], [C.unitType, "salesUnit", "Unit_Type"], [C.customerGroup, "retailPartner", "Customer_Group"], [C.outletClass, "retailPartner", "Outlet_Class"],
      [C.engagement, "retailPartner", "Engagement_Mode"], [C.checkpoint, "principal", "Checkpoint"], [V.packCadence, "principal", "Claim_Pack_Cadence"], [C.activityClass, "activityType", "Activity_Class"],
      [C.postingClass, "activityType", "Posting_Class"], [C.proofRule, "activityType", "Proof_Rule"], [C.optionalStep, "activityType", "Optional_Steps"], [C.preset, "authorityMatrix", "Preset"],
      [C.ruleProcess, "authorityMatrix", "Rule_Process"], [C.levelMode, "authorityMatrix", "L4_Mode"], [C.fundsMode, "authorityMatrix", "Funds_Mode"], [C.principalMode, "authorityMatrix", "Principal_Mode"],
      [C.workspace, "authorityMatrix", "Principal_Workspace"], [C.position, "approverDirectory", "Position"], [C.directoryScope, "approverDirectory", "Process_Scope"], [C.directoryRoleType, "approverDirectory", "Role_Type"],
      [C.directorySource, "approverDirectory", "Source"], [C.delegationKind, "delegation", "Kind"], [C.delegationStatus, "delegation", "Delegation_Status"], [C.stageProcess, "stageMap", "Stage_Process"],
      [C.spineStage, "stageMap", "Spine_Stage"], [C.cancelPhase, "stageMap", "Cancel_Phase"], [C.openClosed, "stageMap", "Open_Closed"], [C.taxKind, "taxClass", "Tax_Kind"], [C.glComponent, "glAccount", "Component"],
      [C.postingRuleKind, "postingRule", "Rule_Kind"], [C.principalOrigin, "postingRule", "Principal_Origin"], [C.fundCheck, "postingRule", "Fund_Check"], [C.recoveryMethod, "postingRule", "Recovery_Method"],
      [C.notificationEvent, "notificationRule", "Event"], [C.notificationChannel, "notificationRule", "Channel"], [C.notificationStatus, "notificationLog", "Delivery_Status"], [C.disputeReason, "disputeRoute", "Reason"],
      [C.disputeCategory, "disputeRoute", "Dispute_Category"], [C.counterparty, "disputeRoute", "Counterparty"], [C.routeTo, "disputeRoute", "Route_To"], [C.personStatus, "person", "Person_Status"],
      [C.contactRole, "person", "Contact_Role"], [C.policyGroup, "policy", "Policy_Group"]
    ];
    for (const [labels, flow, field] of pairs) expect([...Object.values(labels)].sort(), `${FLOWS[flow].name}.${field}`).toEqual([...(listItems(flow, field) ?? [])].sort());
    const recordTypes = listItems("activityLog", "Record_Type") ?? [];
    expect((Object.values(RECORD_TYPE) as Array<string | null>).filter((x) => x !== null && !recordTypes.includes(x))).toEqual([]);
  });

  it("name code-keyed rows by the seed's rule, so a row read from Kissflow keeps its id", () => {
    expect(seed.approverDirectory.every((r) => r.id === CONFIG_ID_FROM_KEY.approverDirectory(r.key))).toBe(true);
    expect(seed.notificationRules.every((r) => r.id === CONFIG_ID_FROM_KEY.notificationRules(r.code))).toBe(true);
    expect(seed.stageMap.every((r) => r.id === CONFIG_ID_FROM_KEY.stageMap(r.stageCode))).toBe(true);
    expect(seed.policySettings.every((r) => r.id === CONFIG_ID_FROM_KEY.policySettings(r.key))).toBe(true);
  });
});

describe("configuration writes on Kissflow", () => {
  const leena = { byPersonId: "ps-leena" };

  it("land as list items, retire by status, never delete, and read back the same", async () => {
    const f = kissflowFactory();
    const svc = f.make();
    const fake = f.fakeOf(svc);
    const row = await svc.config.save("approverDirectory", {
      key: "DIR-90", processScope: "all", position: "key_account_lead", roleType: "primary", personId: "ps-farah", legalEntityId: null, salesUnitId: "su-central", principalId: null, customerGroup: "traditional_trade",
      outletClass: null, customerChain: null, customerAccountId: null, priority: 100, effectiveFrom: "2026-10-01T00:00:00+04:00", effectiveTo: null, status: "active", source: "manual", notes: "Covers the gap"
    }, leena);
    expect(row.id).toBe("dir-90");
    expect(fake.item("approverDirectory", "dir-90")).toMatchObject({ Directory_Key: "DIR-90", Position: "Key Account Lead", Customer_Group: "Traditional Trade", Process_Scope: "All", Effective_From: "2026-10-01", Config_Status: "Active", Person: { _id: expect.any(String) } });
    await svc.config.retire("approverDirectory", "dir-13", { ...leena, note: "Left the company" });
    expect(fake.item("approverDirectory", "dir-13")).toMatchObject({ Config_Status: "Retired", Directory_Key: "DIR-13" });
    // An activity type's optional steps are a Multiselect: a string array.
    const at = (await svc.config.get("activityTypes", "at-flyer"))!;
    await svc.config.save("activityTypes", { ...at, optionalSteps: ["readiness", "review"] }, leena);
    expect(fake.item("activityType", "at-flyer")).toMatchObject({ Type_Name: "at-flyer · Flyer promotion", Optional_Steps: ["Readiness", "Review"] });
    // A new approval rule shares PG Authority Matrix: required live fields carry their stand-ins.
    const rule = await svc.config.save("approvalRules", { ...seed.approvalRules[0]!, id: undefined, name: "Custom: level 2 for e-commerce", preset: "custom", customerGroup: "e_commerce", levelModes: ["off", "required", "off", "off"] }, leena);
    expect(fake.item("authorityMatrix", rule.id)).toMatchObject({ Rule_Name: `${rule.id} · Custom: level 2 for e-commerce`, Preset: "Custom", Min_Amount: 0, Required_Authority_Level: "None", L2_Mode: "Required", Customer_Group: "E-Commerce", Is_Active: true });
    await svc.config.retire("notificationRules", "ntf-03", { ...leena, note: "Covered by the digest" });
    expect(fake.item("notificationRule", "ntf-03")).toMatchObject({ Rule_Code: "NTF-03", Is_Active: false });
    await svc.config.retire("delegations", "dlg-01", { ...leena, note: "Nadia is not travelling" });
    expect(fake.item("delegation", "dlg-01")).toMatchObject({ Delegation_Status: "Cancelled" });
    // A preset switch writes the preset and its two controls, with one activity row.
    const logRows = fake.rows("activityLog").length;
    await svc.config.setPolicy("routing.preset", "reference", leena);
    expect(fake.item("policy", "pol-routing-preset")).toMatchObject({ Policy_Key: "routing.preset", Value_JSON: '"reference"' });
    expect(fake.item("policy", "pol-routing-noMatch")).toMatchObject({ Value_JSON: '"skip"' });
    expect(fake.item("policy", "pol-routing-sod")).toMatchObject({ Value_JSON: '"off"' });
    expect(fake.rows("activityLog").length - logRows).toBe(1);
    expect(fake.rows("activityLog").at(-1)).toMatchObject({ Record_Type: "Policy", Record_Number: "pol-routing-preset", Action: "policySetting.updated" });
    const [notice] = await svc.config.logNotifications([{ ruleId: "ntf-01", event: "submitted", recipientPersonId: "ps-farah", recipientLabel: "Farah Mansour", channel: "in_app", subject: "Waiting for you", body: "Level 1", record: { flow: "promotions", id: "PRM-2026-0174" }, at: DEMO_DESIGN_NOW, status: "sent" }], { kind: "agent", agent: "deadline_shepherd" });
    expect(fake.item("notificationLog", notice!.id)).toMatchObject({ Log_Subject: `${notice!.id} · Waiting for you`, Event: "Submitted", Sent_At: "2026-09-24T05:00:00Z", Notification_Rule: { _id: expect.any(String) } });
    expect(fake.calls.every((c) => c.method !== ("DELETE" as never))).toBe(true);

    const again = await f.reopen(svc, DEMO_DESIGN_NOW);
    for (const k of CONFIG_COLLECTION_KEYS) expect(byId(again.debugWorld()[k] as Array<{ id: string }>), k).toEqual(byId(svc.debugWorld()[k] as Array<{ id: string }>));
    expect(integrityErrors(again.debugWorld())).toEqual([]);
  });

  it("refuse a list value Kissflow does not have before anything is sent, as Kissflow would silently clear it", async () => {
    const fake = createFakeKissflow({ d22Applied: true });
    fake.seedWorld(buildSeedWorld());
    const before = buildSeedWorld();
    const after = structuredClone(before);
    after.stores[0]!.tier = "Z" as never;
    const calls = fake.calls.length;
    await expect(persistChange({ transport: fake, ids: fake.idMap(), offsetMs: 0 }, before, after, ["stores"])).rejects.toMatchObject({ code: "invalid_input", message: expect.stringMatching(/list PG Store Tier has no item "Z"/) });
    expect(fake.calls.slice(calls).filter((c) => c.method === "POST")).toEqual([]);
    // The simulated Kissflow behaves as the live tenant (P9): 200, and the field is cleared.
    const id = fake.idMap().byBusinessId.legalEntity.get("le-main") as string;
    await fake.api("POST", `/form/2/{acc}/${FLOWS.legalEntity.id}/batch`, [{ _id: id, Config_Status: "Archived" }]);
    expect(fake.item("legalEntity", "le-main")?.Config_Status).toBeUndefined();
  });

  it("refuse what the rules refuse, with nothing sent: a changed business key, a locked policy, a cancelled delegation brought back", async () => {
    const f = kissflowFactory();
    const svc = f.make();
    const fake = f.fakeOf(svc);
    const calls = fake.calls.length;
    const dir = (await svc.config.get("approverDirectory", "dir-02"))!;
    await expect(svc.config.save("approverDirectory", { ...dir, key: "DIR-99" }, leena)).rejects.toMatchObject({ code: "invalid_input", message: "The directory key of DIR-02 cannot change; retire the row and add a new one." });
    await expect(svc.config.setPolicy("settler.mayApprovePosting", true, leena)).rejects.toMatchObject({ code: "invalid_state" });
    await svc.config.retire("delegations", "dlg-01", { ...leena, note: "Not needed" });
    const afterRetire = fake.calls.length;
    await expect(svc.config.restore("delegations", "dlg-01", leena)).rejects.toMatchObject({ code: "invalid_state", message: "A cancelled delegation stays cancelled; add a new one instead." });
    expect(fake.calls.length).toBe(afterRetire);
    expect(afterRetire).toBeGreaterThan(calls);
  });
});
