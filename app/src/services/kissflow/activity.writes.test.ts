// The trade activity on the Kissflow side (rebase T2.3, TRADE-ACTIVITY.md): the writer walks the T2.1 graph (field
// assignees, conditional steps, the overdue twin, the principal-return GotoTask), writes the approver users, routing
// record and stamps where each step allows, and a fresh read gives back the same activity. The simulated Kissflow
// enforces what the live probes proved: writes outside a step's rights are refused atomically, naming every field
// (P10); a hidden Reject is refused (P7); a send-back offers only the step's targets.
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { buildSeedWorld } from "@/seed/world";
import type { TradeActivity } from "@/domain/types";
import { createFakeKissflow, FAKE_API_USER, type FakeKissflow } from "./fakeTransport";
import { hydrate, noSeriesCache } from "./hydrate";
import { createKissflowServices, type KissflowServices } from "./index";
import { persistChange } from "./writer";

const RH = "PRM-2027-0007";
const by = (personId: string) => ({ byPersonId: personId });
const me = [{ _id: FAKE_API_USER._id }];

function setup(): { svc: KissflowServices; fake: FakeKissflow } {
  const fake = createFakeKissflow({ d22Applied: true });
  fake.seedWorld(buildSeedWorld());
  const svc = createKissflowServices({
    transport: fake,
    hydrated: { world: buildSeedWorld(), ids: fake.idMap(), flows: [], warnings: [], integrity: [], offsetMs: 0, ms: 0, loadedAt: DEMO_DESIGN_NOW },
    clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }
  });
  return { svc, fake };
}
const steps = (fake: FakeKissflow, from = 0) =>
  fake.calls.slice(from).filter((c) => c.ok && /\/(submit|reject|sendback|withdraw)$/.test(c.path.split("?")[0] ?? "")).map((c) => c.path.split("/").at(-1));
const at = (fake: FakeKissflow, id: string) => fake.item("promotion", id)?._current_step;
const instance = (fake: FakeKissflow, id: string) => {
  const itemId = fake.idMap().byBusinessId.promotion.get(id) as string;
  return { itemId, aiid: fake.idMap().activityInstance.get(itemId) as string };
};

describe("Kissflow writes: the trade activity on the T2.1 graph", () => {
  it("walks Act 7 step by step: field assignees as users, the routing record, the stamps, the principal; a fresh read agrees", async () => {
    const { svc, fake } = setup();
    let from = fake.calls.length;
    const submitted = await svc.tradeActivities.submit(RH, by("ps-rania"));
    expect(steps(fake, from)).toEqual(["submit"]);
    const routing = submitted.tradeActivity.routing;
    expect(fake.item("promotion", RH)).toMatchObject({
      _current_step: "Funds review", Funds_Review_Required: "Yes", Principal_Approval_Required: "Yes", Claim_Source: "Execution", Stage_Code: "ACT.FUNDS",
      // The one-account demo (D30): every cast member's slot holds the item's creator, the API user.
      Level_1_Approver: me, Level_2_Approver: me, Level_3_Approver: me, Level_4_Approver: me, Level_4_Escalation: me, Routing_Hash: routing?.hash, Activity_Type: { _id: expect.any(String) }
    });
    expect(JSON.parse(String(fake.item("promotion", RH)?.Routing_JSON)).snapshot).toEqual(routing?.snapshot);
    from = fake.calls.length;
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    await svc.tradeActivities.approve(RH, by("ps-farah"));
    expect(steps(fake, from)).toEqual(["submit", "submit"]);
    expect(fake.item("promotion", RH)).toMatchObject({ _current_step: "Approval level 2", Level_1_Approved_By: { _id: FAKE_API_USER._id }, Level_1_Approved_On: "2026-09-24", SLA_Breached_L1: "No" });
    for (const approver of ["ps-khalid", "ps-nadia", "ps-tariq"]) await svc.tradeActivities.approve(RH, by(approver));
    expect(at(fake, RH)).toBe("Principal approval");
    await svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "approve" });
    expect(fake.item("promotion", RH)).toMatchObject({ _current_step: "Approved", Principal_Decision: "Approve" });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.integrity).toEqual([]);
    expect(reread.warnings).toEqual([]);
    const local = svc.debugWorld().promotions.find((p) => p.id === RH) as TradeActivity;
    const read = reread.world.promotions.find((p) => p.id === RH) as TradeActivity;
    expect([read.stage, read.status]).toEqual([local.stage, local.status]);
    expect(read.tradeActivity).toMatchObject({
      stageCode: "ACT.APPROVED", routing: { hash: local.tradeActivity.routing?.hash, snapshot: local.tradeActivity.routing?.snapshot, fundsReview: true, principalStep: true },
      levels: local.tradeActivity.levels.map((l) => ({ level: l.level, approverIds: l.approverIds, escalationIds: l.escalationIds, approvedById: l.approvedById, approvedAt: l.approvedAt })),
      principalDecision: { outcome: "approved", byId: "ps-daniel" }, cofundingPct: 60, activityTypeId: "at-seasonal", legalEntityId: local.tradeActivity.legalEntityId, salesUnitId: local.tradeActivity.salesUnitId
    });
  });

  it("follows the principal's return through the GotoTask back to level 1 in one submit", async () => {
    const { svc, fake } = setup();
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    for (const approver of ["ps-farah", "ps-khalid", "ps-nadia", "ps-tariq"]) await svc.tradeActivities.approve(RH, by(approver));
    await svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "dispute", reason: "Split the display weeks" });
    expect(fake.item("promotion", RH)).toMatchObject({ _current_step: "Returned by principal", Principal_Decision: "Dispute", Principal_Decision_Reason: "Split the display weeks" });
    const from = fake.calls.length;
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    expect(steps(fake, from)).toEqual(["submit"]);
    expect(at(fake, RH)).toBe("Approval level 1");
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    // The first pass's stamps stay in Kissflow (Approval Record is read-only where the item is resubmitted); they
    // predate the new routing, so the read does not take them as decisions.
    expect((reread.world.promotions.find((p) => p.id === RH) as TradeActivity).tradeActivity.levels.map((l) => l.approvedById)).toEqual([null, null, null, null]);
  });

  it("enters the overdue twin by writing the SLA flag and submitting the level (P4 F2)", async () => {
    const { svc, fake } = setup();
    const from = fake.calls.length;
    await svc.tradeActivities.escalate("PRM-2026-0157", { by: { kind: "agent", agent: "deadline_shepherd" } });
    expect(steps(fake, from)).toEqual(["submit"]);
    expect(fake.item("promotion", "PRM-2026-0157")).toMatchObject({ _current_step: "Approval level 2 – overdue", SLA_Breached_L2: "Yes" });
    await svc.tradeActivities.approve("PRM-2026-0157", by("ps-nadia"));
    expect(fake.item("promotion", "PRM-2026-0157")).toMatchObject({ _current_step: "Principal approval", Level_2_Approved_By: { _id: FAKE_API_USER._id } });
  });

  it("issues the agreement at Approved and walks acceptance, the customer hold and execution", async () => {
    const { svc, fake } = setup();
    await svc.tradeActivities.hold("PRM-2026-0161", { byPersonId: "ps-rania", reason: "Store refit in the first week" });
    // regress-01 (D115): the draft terms are sent at Approved first (Kissflow takes them at that step only).
    await svc.execution.sendTerms("TT-2026-0161", { kind: "human", personId: "ps-rania" });
    await svc.tradeActivities.confirm("PRM-2026-0161", by("ps-rania"));
    expect(fake.item("promotion", "PRM-2026-0161")).toMatchObject({ _current_step: "Customer acceptance", Agreement_Issued: "Yes", Activity_Status: "On Hold By Customer", Hold_Reason: "Store refit in the first week" });
    const contact = svc.debugWorld().people.find((x) => x.role === "retail" && x.orgId === svc.debugWorld().promotions.find((p) => p.id === "PRM-2026-0161")?.partnerId)?.id ?? "";
    await svc.tradeActivities.accept("PRM-2026-0161", by(contact));
    expect(at(fake, "PRM-2026-0161")).toBe("On hold");
    await svc.tradeActivities.resume("PRM-2026-0161", by("ps-rania"));
    expect(fake.item("promotion", "PRM-2026-0161")).toMatchObject({ _current_step: "Execution", Activity_Status: "Confirmed In Progress" });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect((reread.world.promotions.find((p) => p.id === "PRM-2026-0161") as TradeActivity).tradeActivity).toMatchObject({ stageCode: "ACT.EXEC", agreementIssued: true, activityStatus: "confirmed_in_progress", holdReason: null });
  });

  it("P10: a step refuses writes outside its rights, naming every field, and lands nothing; the writer refuses first", async () => {
    const { svc, fake } = setup();
    const { itemId, aiid } = instance(fake, "PRM-2026-0157"); // Approval level 2: Remarks only
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}`, { Objective: "edited", Planned_Spend: 1, Remarks: "ok" })).rejects.toThrow(/400 KISSFLOW_ERROR_050313 .*Objective, Planned_Spend/);
    expect(fake.item("promotion", "PRM-2026-0157")?.Remarks).toBeUndefined();
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}`, { Remarks: "ok" })).resolves.toBeTruthy();
    // The control sections are locked at an approval step: no approver may rewrite the routing of record.
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}`, { Level_2_Approver: me })).rejects.toThrow(/050313 .*Level_2_Approver/);
    // The services check before sending: a change Kissflow would refuse at this step is refused with no write sent.
    const before = svc.debugWorld();
    const after = structuredClone(before);
    const p = after.promotions.find((x) => x.id === "PRM-2026-0157");
    if (p === undefined) throw new Error("seed");
    p.objective = "edited at level 2";
    const from = fake.calls.length;
    await expect(persistChange({ transport: fake, ids: fake.idMap(), offsetMs: 0 }, before, after, ["promotions"])).rejects.toThrow("Kissflow holds PG Promotion PRM-2026-0157 at the Approval level 2 step, where Objective can no longer be changed; nothing was sent.");
    expect(fake.calls.slice(from).filter((c) => c.method === "POST")).toEqual([]);
  });

  it("P7: Reject is hidden on business steps, and a send-back offers only the step's targets", async () => {
    const { svc, fake } = setup();
    const { itemId, aiid } = instance(fake, "PRM-2026-0157");
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}/reject`, { Note: "x" })).rejects.toThrow(/400 KISSFLOW_ERROR_050312/);
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    await svc.tradeActivities.approve(RH, by("ps-farah"));
    const l2 = instance(fake, RH);
    const path = (await fake.api("GET", `/process/2/{acc}/PG_Promotion_A00/${l2.itemId}/${l2.aiid}/sendback/path`)) as { SendBackPath: Array<{ Name: string }> };
    // Funds review was passed but is not a target of level 2.
    expect(path.SendBackPath.map((x) => x.Name)).toEqual(["Request", "Approval level 1"]);
    await svc.tradeActivities.sendBack(RH, { byPersonId: "ps-khalid", note: "Re-check the store list", to: "ACT.L1" });
    expect(fake.item("promotion", RH)).toMatchObject({ _current_step: "Approval level 1", Send_Back_Count: 1, _note: [{ Note: "Re-check the store list", Type: "sendback" }] });
  });

  it("reads a send-back as the end of the decisions of record from its target on, as the demo store does (review finding 5)", async () => {
    const { svc, fake } = setup();
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    await svc.tradeActivities.approve(RH, by("ps-farah"));
    await svc.tradeActivities.approve(RH, by("ps-khalid"));
    await svc.tradeActivities.sendBack(RH, { byPersonId: "ps-nadia", note: "Level 2 should see the new store list", to: "ACT.L2" });
    const stamps = async () => {
      const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
      const p = reread.world.promotions.find((x) => x.id === RH) as TradeActivity;
      return [p.tradeActivity.stageCode, ...p.tradeActivity.levels.map((l) => l.approvedById)];
    };
    expect(await stamps()).toEqual(["ACT.L2", "ps-farah", null, null, null]);
    expect(svc.debugWorld().promotions.find((x) => x.id === RH)?.tradeActivity?.levels.map((l) => l.approvedById)).toEqual(["ps-farah", null, null, null]);
    await svc.tradeActivities.approve(RH, by("ps-khalid"));
    await svc.tradeActivities.sendBack(RH, { byPersonId: "ps-nadia", note: "Back to the key account lead", to: "ACT.L1" });
    expect(await stamps()).toEqual(["ACT.L1", null, null, null, null]);
  });

  it("withdraws before approval and re-titles a never-submitted draft; a fresh read keeps both as ended, never deleted", async () => {
    const { svc, fake } = setup();
    await svc.tradeActivities.withdraw("PRM-2026-0170", { byPersonId: "ps-omar", note: "Replaced by the Eid plan" });
    await svc.tradeActivities.retire("PRM-2026-0174", { byPersonId: "ps-rania" });
    expect(fake.item("promotion", "PRM-2026-0170")).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "Replaced by the Eid plan", Type: "withdraw" }] });
    expect(fake.item("promotion", "PRM-2026-0174")).toMatchObject({ _status: "Draft", Promotion_Title: expect.stringMatching(/^\[RETIRED\] /) });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    const ended = reread.world.promotions.filter((p) => p.id === "PRM-2026-0170" || p.id === "PRM-2026-0174").map((p) => [p.id, p.status, p.tradeActivity?.stageCode, p.name.startsWith("[RETIRED]")]);
    expect(ended).toEqual([["PRM-2026-0170", "withdrawn", "ACT.CANCELLED", false], ["PRM-2026-0174", "withdrawn", "ACT.CANCELLED", false]]);
    expect(integrityErrors(reread.world)).toEqual([]);
  });
});
