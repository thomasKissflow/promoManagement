// The services contract, as behaviour: the same suite runs on the demo services (demo/services.test.ts) and on the
// Kissflow services over the simulated Kissflow (kissflow/services.contract.test.ts), so both implementations keep the
// same rules, messages and results. Each factory starts from the seed world at the design instant.
import { describe, expect, it } from "vitest";
import { authorityDecisionsBy, coverageReport, decisionsOfRecord, finalApprovalAt, simulateRouting, type DecisionOfRecord } from "@/domain/engines";
import type { Actor, AgentRun, DirectoryRow, UndoKind } from "@/domain/types";
import { addDays } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { ServiceError, SUPPORTED_UNDO_KINDS } from "./contracts";
import type { ServicesFactory, TestServices } from "./factories";
import { approveThrough } from "./approvals.testkit";

const rania: Actor = { kind: "human", personId: "ps-rania" };
const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const faisal: Actor = { kind: "human", personId: "ps-faisal" };

export function servicesContract(f: ServicesFactory): void {
const make = (): TestServices => f.make();
const makeAt = (iso: string): TestServices => f.make(iso);
function intact(svc: TestServices): void {
  expect(integrityErrors(svc.debugWorld())).toEqual([]);
}
async function refusedWith(p: Promise<unknown>, code: ServiceError["code"]): Promise<void> {
  await expect(p).rejects.toBeInstanceOf(ServiceError);
  await expect(p).rejects.toMatchObject({ code });
}

describe(`${f.name} services: envelopes`, () => {
  it("drafts, submits and approves requests: a new envelope is created and a top-up raises the cap", async () => {
    const svc = make();
    const draft = await svc.envelopes.createRequest({ kind: "top_up", principalId: "pr-orchardline", envelopeId: "env-orc-fy27h1", name: "Orchardline FY27 H1 top-up", amount: 100_000, brandIds: ["br-orchard-bars"], periodStart: "2027-01-01T00:00:00+04:00", periodEnd: "2027-06-30T00:00:00+04:00", objective: "Ramadan bars", requestedById: "ps-arjun" }, { kind: "human", personId: "ps-arjun" });
    expect(draft).toMatchObject({ id: "ER-2026-019", status: "draft" });
    await svc.envelopes.submitRequest(draft.id, { kind: "human", personId: "ps-arjun" });
    await svc.envelopes.decideRequest(draft.id, { decision: "approved", byPersonId: "ps-claire" });
    expect((await svc.envelopes.get("env-orc-fy27h1"))?.cap).toBe(1_500_000);
    const created = await svc.envelopes.decideRequest("ER-2026-017", { decision: "approved", byPersonId: "ps-daniel", note: "Agreed" });
    expect(await svc.envelopes.get(created.envelopeId ?? "")).toMatchObject({ cap: 2_600_000, principalId: "pr-halden", tradeBudgetId: "tb-halden-fy27" });
    await refusedWith(svc.envelopes.decideRequest("ER-2026-017", { decision: "rejected", byPersonId: "ps-daniel" }), "invalid_state");
    intact(svc);
  });
});

describe(`${f.name} services: promotions`, () => {
  it("creates a draft inside an approved envelope and refuses one outside it (BR1)", async () => {
    const svc = make();
    const input = { name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start: "2027-03-10T00:00:00+04:00", end: "2027-03-20T00:00:00+04:00", seasonalWindowId: "sw-eid-fitr-2027", objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] };
    const p = await svc.promotions.createDraft(input, rania);
    expect(p).toMatchObject({ id: "PRM-2027-0008", status: "draft", stage: "proposal", plannedSpend: 35_000, principalId: "pr-halden", mechanicIds: ["mech-price-off"] });
    expect(p.storeIds).toHaveLength(9);
    await refusedWith(svc.promotions.createDraft({ ...input, brandId: "br-orchard-bars" }, rania), "invalid_input");
    intact(svc);
  });
  it("runs Act 7 on Ramadan Hydration on its own steps: edit, submit, funds review with a note, the levels and the principal, then the plan is locked (BR4, D62)", async () => {
    const svc = make();
    const rh = await svc.promotions.updateDraft("PRM-2027-0007", { partnerCommitment: "14 gondola ends", agreeProposal: true }, rania);
    expect(rh.proposalAgreedAt).toBe(DEMO_DESIGN_NOW);
    const submitted = await svc.tradeActivities.submit("PRM-2027-0007", { byPersonId: "ps-rania" });
    expect(submitted).toMatchObject({ requestedSpend: 610_000, tradeActivity: { stageCode: "ACT.FUNDS" } });
    const approved = await approveThrough(svc, "PRM-2027-0007", { funds: "Within envelope after reallocation" });
    expect(approved.tradeActivity.stageCode).toBe("ACT.APPROVED");
    expect(approved.approvals[0]).toMatchObject({ step: "funds", decision: "approved_with_note", byId: "ps-arjun", note: "Within envelope after reallocation" });
    await refusedWith(svc.promotions.updateDraft("PRM-2027-0007", { name: "late change" }, rania), "invalid_state");
    intact(svc);
  });
  it("records the three-party agreement on the day the builder's date input names, never a later one", async () => {
    const svc = make();
    await refusedWith(svc.promotions.updateDraft("PRM-2027-0007", { agreeProposal: true, agreedAt: "2026-09-24" }, rania), "invalid_input");
    await expect(svc.promotions.updateDraft("PRM-2027-0007", { agreeProposal: true, agreedAt: "2026-09-25T00:00:00+04:00" }, rania)).rejects.toMatchObject({ code: "invalid_input", message: "The agreement date cannot be in the future." });
    expect((await svc.promotions.get("PRM-2027-0007"))?.proposalAgreedAt).toBeNull();
    const p = await svc.promotions.updateDraft("PRM-2027-0007", { agreeProposal: true, agreedAt: "2026-09-22T00:00:00+04:00" }, rania);
    expect([p.proposalAgreedAt, p.tradeActivity?.stageCode]).toEqual(["2026-09-22T00:00:00+04:00", "ACT.REQ"]);
    intact(svc);
  });
  it("rebuilds replaced lines: doubling quantities doubles line and promotion spend, ids restart at L1", async () => {
    const svc = make();
    const lines = await svc.promotions.lines("PRM-2026-0172");
    expect(lines.map((l) => l.plannedSpend)).toEqual([90_000, 70_000, ...Array<number>(14).fill(5_000)]);
    const doubled = lines.map((l) => ({ ...l, plannedQty: l.plannedQty * 2 }));
    const p = await svc.promotions.updateDraft("PRM-2026-0172", { lines: doubled }, rania);
    const after = await svc.promotions.lines("PRM-2026-0172");
    expect(after.map((l) => l.plannedSpend)).toEqual(lines.map((l) => l.plannedSpend * 2));
    expect(p.plannedSpend).toBe(460_000);
    const reordered = await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ ...after[1], id: "PRM-2026-0142-L9", promotionId: "PRM-2026-0142", plannedSpend: 1 } as never, after[0]] }, rania);
    expect((await svc.promotions.lines("PRM-2026-0172")).map((l) => [l.id, l.promotionId, l.plannedSpend])).toEqual([["PRM-2026-0172-L1", "PRM-2026-0172", 140_000], ["PRM-2026-0172-L2", "PRM-2026-0172", 180_000]]);
    expect(reordered.plannedSpend).toBe(320_000);
    expect((await svc.promotions.lines("PRM-2026-0142")).length).toBe(17);
    await expect(svc.promotions.updateDraft("PRM-2026-0172", { end: "2027-02-01T00:00:00+04:00" }, rania)).rejects.toMatchObject({ code: "invalid_input", message: "The window ends before it starts." });
    await expect(svc.promotions.updateDraft("PRM-2026-0172", { start: "2027-02-10" }, rania)).rejects.toMatchObject({ code: "invalid_input", message: "The start date must be a Dubai date and time such as 2026-07-01T00:00:00+04:00." });
    intact(svc);
  });
  it("replaces draft lines; a send-back and a resubmit count a revision; review closes only at review (on the activity's own steps, D62)", async () => {
    const svc = make();
    const p = await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-display", skuId: null, storeId: "st-pg-al-barsha", plannedQty: 4, unitRate: 5_000, targetQty: 1_200, note: null }] }, rania);
    expect([p.plannedSpend, (await svc.promotions.lines("PRM-2026-0172")).length]).toEqual([20_000, 1]);
    const back = await svc.tradeActivities.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer", to: "ACT.REQ" });
    expect([back.tradeActivity.stageCode, back.tradeActivity.sendBackCount, back.status]).toEqual(["ACT.REQ", 1, "sent_back"]);
    expect((await svc.tradeActivities.submit("PRM-2026-0170", { byPersonId: "ps-omar" })).revision).toBe(1);
    expect((await svc.tradeActivities.submit("PRM-2026-0174", { byPersonId: "ps-rania" })).revision).toBe(0);
    await refusedWith(svc.tradeActivities.sendBack("PRM-2026-0163", { byPersonId: "ps-arjun", note: " ", to: "ACT.REQ" }), "invalid_input");
    expect((await svc.tradeActivities.closeReview("PRM-2026-0137", { byPersonId: "ps-rania" })).status).toBe("closed");
    await refusedWith(svc.tradeActivities.closeReview("PRM-2026-0149", { byPersonId: "ps-rania" }), "invalid_state");
    intact(svc);
  });
});

describe(`${f.name} services: nothing broken is ever stored`, () => {
  const draft = { name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start: "2027-03-10T00:00:00+04:00", end: "2027-03-20T00:00:00+04:00", seasonalWindowId: null, objective: "Eid baskets", successMetric: "Incremental cases" };
  const line = { mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null };
  it("refuses a draft whose lines name an unknown mechanic or SKU, and stores nothing", async () => {
    const svc = make();
    const before = svc.debugWorld();
    await refusedWith(svc.promotions.createDraft({ ...draft, lines: [{ ...line, mechanicId: "mech-nope" }] }, rania), "invalid_input");
    await expect(svc.promotions.createDraft({ ...draft, lines: [{ ...line, skuId: "sku-nope" }] }, rania)).rejects.toThrow("This change was not saved: promotion line PRM-2027-0008-L1 points to skus/sku-nope, which does not exist.");
    const after = svc.debugWorld();
    expect([after.promotions.length, after.promotionLines.length, after.activity.length]).toEqual([before.promotions.length, before.promotionLines.length, before.activity.length]);
  });
  it("refuses a date-only start with a message a form can show", async () => {
    const svc = make();
    await refusedWith(svc.promotions.createDraft({ ...draft, start: "2027-03-10", lines: [line] }, rania), "invalid_input");
    await expect(svc.promotions.createDraft({ ...draft, start: "2027-03-10", lines: [line] }, rania)).rejects.toThrow("The start date must be a Dubai date and time such as 2026-07-01T00:00:00+04:00.");
  });
  it("refuses evidence captured with a UTC timestamp", async () => {
    const svc = make();
    const input = { visitId: null, promotionId: "PRM-2026-0149", storeId: "st-pg-mirdif", capturedBy: { kind: "field" as const, personId: "ps-joel" }, lat: 25.218, lng: 55.421, geofence: "inside" as const, photo: { kind: "illustration" as const, seed: "z", display: true, priceTag: "promo" as const, brandHue: 150 }, verdicts: [], source: "pending" as const, aiConfidence: null, capturedAt: "2026-09-24T05:00:00Z" };
    await expect(svc.execution.addEvidence(input, { kind: "human", personId: "ps-joel" })).rejects.toMatchObject({ code: "invalid_input", message: "The capture time must be a Dubai date and time such as 2026-07-01T00:00:00+04:00." });
    expect(svc.debugWorld().evidence.some((e) => e.id === "EV-N-0001")).toBe(false);
  });
  it("checks dates on every write that takes one", async () => {
    const svc = make();
    const bad = "2026-09-24";
    await refusedWith(svc.envelopes.createRequest({ kind: "new", principalId: "pr-halden", envelopeId: null, name: "x", amount: 1, brandIds: ["br-halden-chill"], periodStart: bad, periodEnd: "2027-06-30T00:00:00+04:00", objective: "x", requestedById: "ps-arjun" }, rania), "invalid_input");
    await refusedWith(svc.claims.ingestDocument({ documentNumber: "DF-CLM-0699", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: null, format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "x.xlsx", documentTotal: 1, intakeConfidence: null, intakeSource: "manual", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "x", retailerRef: "x", periodStart: bad, periodEnd: bad, claimedQty: 1, claimedAmount: 1 }] }, mariam), "invalid_input");
    await refusedWith(svc.claimPacks.draft({ principalId: "pr-orchardline", promotionIds: ["PRM-2026-0137"], cadence: "monthly", periodStart: bad, periodEnd: "2026-08-31T00:00:00+04:00", narrativeId: null }, mariam), "invalid_input");
    await refusedWith(svc.learning.saveAiOutput({ kind: "approval_brief", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, tag: "AI", state: "ready", model: "m", basis: "b", generatedAt: bad, text: "t", textAr: null }, rania), "invalid_input");
    await refusedWith(svc.agents.logRun({ agent: "evidence_chaser", trigger: { kind: "clock", event: "tick" }, inputs: {}, actions: [], recordsTouched: [], policyApplied: {}, confidence: null, outcome: "done", escalatedTo: null, undo: null, model: null, tokens: null, idempotencyKey: "k-bad-date", at: bad, note: "x" }), "invalid_input");
    await refusedWith(svc.promotions.updateDraft("PRM-2026-0172", { end: bad }, rania), "invalid_input");
    intact(svc);
  });
});

describe(`${f.name} services: execution`, () => {
  it("accepts terms, confirms readiness (BR12), records receipt, completes a visit, adds and overrides evidence", async () => {
    const svc = make();
    await svc.execution.acceptTerms("TT-2026-0152", { byPersonId: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores" });
    expect((await svc.promotions.get("PRM-2026-0152"))?.stage).toBe("readiness");
    await refusedWith(svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: -1 }), "invalid_input");
    await refusedWith(svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 1.5 }), "invalid_input");
    await svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 900 });
    expect((await svc.execution.recordReceipt("RD-2026-0153-jvc", { byPersonId: "ps-faisal", receivedQty: 876 })).redispatchRequested).toBe(true);
    const visit = await svc.execution.recordVisit("VS-2026-0149-mirdif", { byPersonId: "ps-joel", checklist: [{ label: "Display built", done: true }], note: null });
    expect(visit.status).toBe("completed");
    const ev = await svc.execution.addEvidence({ visitId: visit.id, promotionId: "PRM-2026-0149", storeId: "st-pg-mirdif", capturedBy: { kind: "field", personId: "ps-joel" }, lat: 25.218, lng: 55.421, geofence: "inside", photo: { kind: "illustration", seed: "new", display: true, priceTag: "promo", brandHue: 150 }, verdicts: [], source: "pending", aiConfidence: null }, { kind: "human", personId: "ps-joel" });
    expect(ev).toMatchObject({ id: "EV-N-0001", capturedAt: DEMO_DESIGN_NOW });
    const over = await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-rania", check: "price", state: "pass", note: "Tag fixed by 4 pm" });
    expect(over.override?.state).toBe("pass");
    await expect(svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-arjun", check: "display", state: "fail", note: "Second opinion" })).rejects.toMatchObject({ code: "invalid_state", message: "This photo already has an override." });
    expect((await svc.execution.evidence({ promotionId: "PRM-2026-0149" })).find((e) => e.id === ev.id)?.override).toMatchObject({ byId: "ps-rania", check: "price", note: "Tag fixed by 4 pm" });
    intact(svc);
  });
});

describe(`${f.name} services: Act 9 visits and field updates`, () => {
  it("plans a visit only for an approved promotion, a store in scope and a field merchandiser, one open visit at a time", async () => {
    const svc = make();
    const input = { promotionId: "PRM-2026-0149", storeId: "st-pg-deira", merchandiserId: "ps-joel", scheduledFor: "2026-09-26T10:00:00+04:00" };
    await refusedWith(svc.execution.scheduleVisit({ ...input, promotionId: "PRM-2027-0007" }, rania), "invalid_state");
    await refusedWith(svc.execution.scheduleVisit({ ...input, storeId: "st-df-karama" }, rania), "invalid_input");
    await refusedWith(svc.execution.scheduleVisit({ ...input, merchandiserId: "ps-rania" }, rania), "invalid_input");
    await refusedWith(svc.execution.scheduleVisit({ ...input, scheduledFor: "2026-09-26" }, rania), "invalid_input");
    const v = await svc.execution.scheduleVisit({ ...input, note: "Re-shoot after the price fix" }, rania);
    // Deira already has a completed visit for this promotion, so the new one takes the next free id.
    expect(v).toMatchObject({ id: "VS-2026-0149-deira-2", status: "scheduled", visitedAt: null, note: "Re-shoot after the price fix" });
    expect(v.checklist.map((c) => c.done)).toEqual([false, false, false]);
    await expect(svc.execution.scheduleVisit(input, rania)).rejects.toMatchObject({ code: "invalid_state", message: "Palmgate Deira already has a planned visit for Back to School Hair Care." });
    intact(svc);
  });
  it("completes a visit at a past time, never a future one, and logs the note", async () => {
    const svc = make();
    await refusedWith(svc.execution.recordVisit("VS-2026-0149-mirdif", { byPersonId: "ps-joel", checklist: [], visitedAt: "2026-09-24T10:00:00+04:00" }), "invalid_input");
    const v = await svc.execution.recordVisit("VS-2026-0149-mirdif", { byPersonId: "ps-joel", checklist: [], note: "Gondola end checked", visitedAt: "2026-09-24T08:15:00+04:00" });
    expect([v.status, v.visitedAt]).toEqual(["completed", "2026-09-24T08:15:00+04:00"]);
    expect((await svc.activity.list({ limit: 1 }))[0]).toMatchObject({ action: "visit.completed", note: "Gondola end checked" });
    intact(svc);
  });
  it("appends execution updates; one with an issue is the exception", async () => {
    const svc = make();
    await refusedWith(svc.execution.logUpdate("VS-2026-0149-mirdif", { byPersonId: "ps-joel", text: " ", issue: null }), "invalid_input");
    await refusedWith(svc.execution.logUpdate("VS-2026-0149-mirdif", { byPersonId: "ps-joel", text: "Fix by 4", issue: { check: "price", owner: null, dueAt: "16:00" } }), "invalid_input");
    await svc.execution.logUpdate("VS-2026-0149-mirdif", { byPersonId: "ps-joel", text: "Gondola end up", issue: null });
    const v = await svc.execution.logUpdate("VS-2026-0149-mirdif", { byPersonId: "ps-joel", text: " Price tag is wrong, store manager will fix by 4 pm ", issue: { check: "price", owner: " store manager ", dueAt: "2026-09-24T16:00:00+04:00" } });
    expect(v.updates?.map((u) => [u.text, u.channel, u.issue])).toEqual([
      ["Gondola end up", "typed", null],
      ["Price tag is wrong, store manager will fix by 4 pm", "typed", { check: "price", owner: "store manager", dueAt: "2026-09-24T16:00:00+04:00" }]
    ]);
    expect((await svc.activity.list({ limit: 2 })).map((a) => [a.action, a.summary])).toEqual([
      ["visit.exception", "Execution update at Palmgate Mirdif; exception raised: price issue"],
      ["visit.update", "Execution update at Palmgate Mirdif"]
    ]);
    intact(svc);
  });
});

describe(`${f.name} services: Act 8 terms and readiness on Ramadan Hydration 2027 (carry R-3)`, () => {
  const RH = "PRM-2027-0007";
  async function atPublish(svc: TestServices): Promise<void> {
    const lines = await svc.promotions.lines(RH);
    const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
    await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true }, rania);
    await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
    await approveThrough(svc, RH, { funds: "With the reallocation" });
  }
  it("generates the bilingual terms, sends them, and acceptance schedules the plan and opens readiness for 14 stores, 2 short of ERP stock", async () => {
    const svc = make();
    await refusedWith(svc.execution.generateTerms(RH, rania), "invalid_state");
    await atPublish(svc);
    const draft = await svc.execution.generateTerms(RH, rania);
    expect(draft).toMatchObject({ id: "TT-2027-0007", partnerId: "rp-palmgate", language: "en+ar", status: "draft", generatedAt: DEMO_DESIGN_NOW, sentAt: null });
    await refusedWith(svc.execution.generateTerms(RH, rania), "invalid_state");
    await refusedWith(svc.execution.acceptTerms(draft.id, { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends" }), "invalid_state");
    expect(await svc.execution.sendTerms(draft.id, rania)).toMatchObject({ status: "sent", sentAt: DEMO_DESIGN_NOW });
    expect((await svc.promotions.get(RH))?.tradeActivity?.stageCode).toBe("ACT.APPROVED");
    // Sending to a portal customer issues the agreement (TermsPanel): the activity moves on to the customer's acceptance.
    expect((await svc.tradeActivities.confirm(RH, { byPersonId: "ps-rania" })).tradeActivity.stageCode).toBe("ACT.ACCEPT");
    await refusedWith(svc.execution.sendTerms(draft.id, rania), "invalid_state");
    await refusedWith(svc.execution.acceptTerms(draft.id, { byPersonId: "ps-faisal", slotsCommitted: "  " }), "invalid_input");
    const accepted = await svc.execution.acceptTerms(draft.id, { byPersonId: "ps-faisal", slotsCommitted: " Gondola end in all 14 stores from 8 Feb 2027 " });
    expect(accepted).toMatchObject({ status: "accepted", acceptedById: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores from 8 Feb 2027", erpOrderRef: "SO-2027-0007" });
    // Faisal holds the customer's acceptance, so accepting the terms is that step (no legacy move, D62/fix-1): on to readiness.
    expect(await svc.promotions.get(RH)).toMatchObject({ tradeActivity: { stageCode: "ACT.READY" }, partnerCommitment: "Gondola end in all 14 stores from 8 Feb 2027" });
    const rows = await svc.execution.readiness({ promotionId: RH });
    expect(rows).toHaveLength(14);
    expect(new Set(rows.map((r) => r.confirmBy))).toEqual(new Set(["2026-09-27T18:00:00+04:00"]));
    expect(rows.every((r) => r.checkedAt === DEMO_DESIGN_NOW && r.confirmedQty === null && r.receivedQty === null)).toBe(true);
    expect(rows.find((r) => r.id === "RD-2027-0007-marina")).toMatchObject({ plannedQty: 1_200, erpStockQty: 1_610 });
    expect(rows.filter((r) => r.erpStockQty < r.plannedQty).map((r) => [r.storeId, r.plannedQty, r.erpStockQty])).toEqual([["st-pg-al-ain", 600, 444], ["st-pg-rak", 600, 468]]);
    expect((await svc.activity.list({ limit: 1 }))[0].summary).toBe("Accepted terms for Ramadan Hydration 2027; order SO-2027-0007 recorded to the simulated ERP; store quantities for 14 stores open for confirmation; the customer's acceptance: now at Readiness");
    intact(svc);
  });
  it("confirms quantities until the deadline, records a receipt 24 cases short with a re-dispatch, and refuses at 18:00 on 27 Sep", async () => {
    const svc = make();
    await atPublish(svc);
    await svc.execution.generateTerms(RH, rania);
    await svc.execution.sendTerms("TT-2027-0007", rania);
    await svc.tradeActivities.confirm(RH, { byPersonId: "ps-rania" });
    await svc.execution.acceptTerms("TT-2027-0007", { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends" });
    await svc.execution.confirmReadiness("RD-2027-0007-deira", { byPersonId: "ps-faisal", confirmedQty: 1_200 });
    const short = await svc.execution.recordReceipt("RD-2027-0007-deira", { byPersonId: "ps-faisal", receivedQty: 1_176 });
    expect([short.receivedQty, short.redispatchRequested]).toEqual([1_176, true]);
    const later = await f.reopen(svc, "2026-09-27T18:00:00+04:00");
    await expect(later.execution.confirmReadiness("RD-2027-0007-marina", { byPersonId: "ps-faisal", confirmedQty: 1_200 })).rejects.toMatchObject({ code: "invalid_state", message: "The confirmation window has closed." });
    intact(later);
  });
});

describe(`${f.name} services: the readiness lock matches the Deadline Shepherd`, () => {
  it("refuses a confirmation at the deadline itself (the Shepherd locks at the deadline) and takes one a second before", async () => {
    const confirmBy = make().debugWorld().storeReadiness.find((r) => r.id === "RD-2026-0153-jvc")?.confirmBy;
    expect(confirmBy).toBe("2026-09-27T18:00:00+04:00");
    await expect(makeAt("2026-09-27T18:00:00+04:00").execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 900 })).rejects.toMatchObject({ code: "invalid_state", message: "The confirmation window has closed." });
    const early = makeAt("2026-09-27T17:59:59+04:00");
    expect((await early.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 900 })).confirmedQty).toBe(900);
    intact(early);
  });
});

describe(`${f.name} services: claims, disputes and settlements`, () => {
  it("runs Acts 2–3: 58,800 disputed, 46,800 recovered, 12,000 accepted on new evidence, then settles and closes", async () => {
    const svc = make();
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
    const d4 = (await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, note: "No proof for 3 stores", dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } })).dispute;
    const d5 = (await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } })).dispute;
    if (d4 === null || d5 === null) throw new Error("disputes missing");
    expect([d4.id, d5.id, d4.slaDueAt]).toEqual(["DSP-2026-031", "DSP-2026-032", "2026-10-04T09:00:00+04:00"]);
    await refusedWith(svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 1, by: mariam }), "invalid_input");
    await svc.disputes.move(d4.id, "with_retailer", mariam);
    expect((await svc.disputes.respond(d4.id, { by: faisal, body: "Two stores accepted; photo attached for Motor City" })).status).toBe("responded");
    await svc.disputes.resolve(d4.id, { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
    await svc.disputes.resolve(d5.id, { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
    await refusedWith(svc.disputes.resolve(d5.id, { byPersonId: "ps-mariam", recovered: 1, accepted: 0, writtenOff: 0 }), "invalid_state");
    const lines = await svc.claims.lines({ claimId: "DN-PG-2291" });
    const l4 = lines[3];
    const l5 = lines[4];
    expect([d4.amount + d5.amount, l4.recoveredAmount + l5.recoveredAmount, 12_000]).toEqual([58_800, 46_800, 12_000]);
    const { settlement, creditNote } = await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: l4.id, amount: l4.acceptedAmount }], by: mariam });
    expect([settlement.amount, creditNote.amount, settlement.erpPosting]).toEqual([144_000, 144_000, "queued"]);
    expect((await svc.claims.get("DN-PG-2291"))?.status).toBe("closed");
    intact(svc);
  });
  it("compares the money guards in fils: on an uneven split (11 stores, 3 blocked) the proven share and the rest both go through", async () => {
    const svc = make();
    const claimed = 168_000;
    const accepted = Math.round(((claimed * 8) / 11) * 100) / 100;
    const rest = Math.round((claimed - accepted) * 100) / 100;
    // 168,000 − 122,181.82 is 45,818.17999… as a float: the raw guards would refuse the 45,818.18 a person types.
    expect([accepted, rest, claimed - accepted < rest]).toEqual([122_181.82, 45_818.18, true]);
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: accepted, by: mariam });
    const { dispute } = await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: rest, by: mariam, dispute: { reason: "missing_evidence", slaDays: 10 } });
    if (dispute === null) throw new Error("dispute missing");
    await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: accepted }], by: mariam });
    // Palmgate proves the 3 stores: the dispute closes as accepted, and the rest is settled against the new room.
    await svc.disputes.resolve(dispute.id, { byPersonId: "ps-mariam", recovered: 0, accepted: rest, writtenOff: 0 });
    const { settlement } = await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: rest }], by: mariam });
    expect(settlement.amount).toBe(rest);
    await refusedWith(svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 0.01 }], by: mariam }), "invalid_input");
    intact(svc);
  });
  it("refuses a settlement that names a line twice, so two allocations can never over-pay it", async () => {
    const svc = make();
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 100_000, by: mariam });
    const twice = svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 80_000 }, { lineId: "DN-PG-2291-L4", amount: 80_000 }], by: mariam });
    await expect(twice).rejects.toMatchObject({ code: "invalid_input", message: "Each line can appear once in a settlement." });
    await refusedWith(svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 100_001 }], by: mariam }), "invalid_input");
    expect((await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 100_000 }], by: mariam })).settlement.amount).toBe(100_000);
    intact(svc);
  });
  it("refuses to settle a void claim", async () => {
    const svc = make();
    await svc.claims.ingestDocument({ documentNumber: "DF-CLM-0625", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "DF-CLM-0625.xlsx", documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0625-1", periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
    const run = await svc.agents.logRun({ agent: "claim_intake", trigger: { kind: "event", event: "document.received" }, inputs: {}, actions: [], recordsTouched: [{ kind: "claim", id: "DF-CLM-0625" }], policyApplied: {}, confidence: 0.97, outcome: "done", escalatedTo: null, undo: { kind: "void_claim", target: { kind: "claim", id: "DF-CLM-0625" } }, model: null, tokens: null, idempotencyKey: "claim_intake:DF-CLM-0625", at: DEMO_DESIGN_NOW, note: "Read DF-CLM-0625" });
    await svc.agents.undo(run.id, { byPersonId: "ps-mariam" });
    await expect(svc.settlements.approve({ claimId: "DF-CLM-0625", allocations: [{ lineId: "DF-CLM-0625-L1", amount: 1 }], by: mariam })).rejects.toMatchObject({ code: "invalid_state", message: "DF-CLM-0625 is void." });
  });
  it("resolves a dispute whose parts add up to the fils, and refuses parts that do not", async () => {
    const svc = make();
    const { dispute } = await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 0.3, by: mariam, dispute: { reason: "over_claim", slaDays: 10 } });
    if (dispute === null) throw new Error("dispute missing");
    await refusedWith(svc.disputes.resolve(dispute.id, { byPersonId: "ps-mariam", recovered: 0.1, accepted: 0.1, writtenOff: 0 }), "invalid_input");
    await refusedWith(svc.disputes.resolve(dispute.id, { byPersonId: "ps-mariam", recovered: 0.4, accepted: -0.1, writtenOff: 0 }), "invalid_input");
    const resolved = await svc.disputes.resolve(dispute.id, { byPersonId: "ps-mariam", recovered: 0.1, accepted: 0.2, writtenOff: 0 });
    expect(resolved.status).toBe("resolved");
    const line = (await svc.claims.lines({ claimId: "DN-PG-2291" }))[3];
    expect([line.disputedAmount, line.recoveredAmount, line.acceptedAmount]).toEqual([0, 0.1, 0.2]);
    intact(svc);
  });
  it("refuses a resolution whose recovered, accepted and written-off amounts do not add up to the dispute", async () => {
    const svc = make();
    await expect(svc.disputes.resolve("DSP-2026-030", { byPersonId: "ps-mariam", recovered: 5_000, accepted: 0, writtenOff: 0 })).rejects.toMatchObject({ code: "invalid_input", message: "Recovered, accepted and written off must add up to AED 6,000." });
    await refusedWith(svc.disputes.resolve("DSP-2026-030", { byPersonId: "ps-mariam", recovered: 4_000, accepted: 2_000, writtenOff: 1 }), "invalid_input");
    expect((await svc.disputes.get("DSP-2026-030"))?.status).toBe("raised");
    expect((await svc.claims.lines({ claimId: "SQ-DN-3290" }))[0].disputedAmount).toBe(6_000);
  });
  it("refuses a bad SLA with a service error, not a RangeError", async () => {
    const svc = make();
    for (const slaDays of [Number.NaN, 0, -3, 1.5]) {
      await expect(svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 1_000, by: mariam, dispute: { reason: "over_claim", slaDays } }), String(slaDays)).rejects.toMatchObject({ code: "invalid_input", message: "The SLA must be a whole number of days, one or more." });
    }
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    await expect(svc.claimPacks.dispute("CP-2026-014", { byPersonId: "ps-daniel", amount: 1_000, reason: "over_claim", body: "Check the display lines", slaDays: Number.NaN })).rejects.toMatchObject({ code: "invalid_input", message: "The SLA must be a whole number of days, one or more." });
    intact(svc);
  });
  it("refuses a dispute response from someone who is not in the directory", async () => {
    const svc = make();
    await expect(svc.disputes.respond("DSP-2026-027", { by: { kind: "human", personId: "ps-nobody" }, body: "Accepted" })).rejects.toMatchObject({ code: "not_found", message: "Person ps-nobody was not found." });
    expect((await svc.disputes.get("DSP-2026-027"))?.status).toBe("with_retailer");
  });
  it("ingests a document, records a match, writes off, attaches a letter, posts and reverses settlements", async () => {
    const svc = make();
    const claim = await svc.claims.ingestDocument({ documentNumber: "DF-CLM-0620", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "DF-CLM-0620.xlsx", documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0620-1", periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
    expect(claim).toMatchObject({ id: "DF-CLM-0620", status: "open", receivedAt: DEMO_DESIGN_NOW });
    await refusedWith(svc.claims.ingestDocument({ documentNumber: "DN-PG-2291" } as never, mariam), "invalid_input");
    const m = await svc.claims.recordMatch({ claimLineId: "DF-CLM-0620-L1", promotionLineIds: [], erpInvoiceIds: [], evidenceIds: [], duplicateOfLineId: null, agentDecision: "escalated", agentRunId: null, explanationId: null }, { kind: "agent", agent: "exception_worker" });
    expect(m.id).toBe("MR-DF-CLM-0620-L1");
    await svc.claims.decideLine({ lineId: "DF-CLM-0620-L1", action: "write_off", amount: 4_000, by: { kind: "human", personId: "ps-arjun" }, note: "Below the recovery threshold" });
    expect((await svc.claims.get("DF-CLM-0620"))?.status).toBe("closed");
    await svc.disputes.attachLetter("DSP-2026-030", "AI-MX-DN-PG-2291-L5", mariam);
    // The overnight posting sets were reversed before posting (S3, D54): the legacy ERP path refuses them (D67).
    await refusedWith(svc.settlements.markPosted("STL-2026-0319", mariam), "invalid_state");
    await refusedWith(svc.settlements.reverse("STL-2026-0320", mariam), "invalid_state");
    // A legacy settlement (no posting set) still posts and reverses on that path.
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 100_000, by: mariam });
    const a = (await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 60_000 }], by: mariam })).settlement;
    const b = (await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 40_000 }], by: mariam })).settlement;
    expect((await svc.settlements.markPosted(a.id, mariam)).status).toBe("posted");
    await refusedWith(svc.settlements.reverse(a.id, mariam), "invalid_state");
    expect((await svc.settlements.reverse(b.id, mariam)).status).toBe("reversed");
    expect((await svc.settlements.creditNotes({ settlementId: b.id }))[0].status).toBe("void");
    intact(svc);
  });
});

describe(`${f.name} services: landing counts stay true under every allowed flow`, () => {
  const desk = async (svc: TestServices) => {
    const s = await svc.summary();
    return [s.exceptions, s.claimLinesAwaitingDecision, s.openDisputes, s.disputesPastSla];
  };
  const ingest = (svc: TestServices, documentNumber: string) =>
    svc.claims.ingestDocument({ documentNumber, partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: `${documentNumber}.xlsx`, documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: `${documentNumber}-1`, periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
  const match = (svc: TestServices, claimLineId: string, agentDecision: "escalated" | "straight_through") =>
    svc.claims.recordMatch({ claimLineId, promotionLineIds: [], erpInvoiceIds: [], evidenceIds: [], duplicateOfLineId: null, agentDecision, agentRunId: null, explanationId: null }, { kind: "agent", agent: "exception_worker" });
  const voidRun = (svc: TestServices, claimId: string) =>
    svc.agents.logRun({ agent: "claim_intake", trigger: { kind: "event", event: "document.received" }, inputs: {}, actions: [], recordsTouched: [{ kind: "claim", id: claimId }], policyApplied: {}, confidence: 0.97, outcome: "done", escalatedTo: null, undo: { kind: "void_claim", target: { kind: "claim", id: claimId } }, model: null, tokens: null, idempotencyKey: `claim_intake:${claimId}`, at: DEMO_DESIGN_NOW, note: `Read ${claimId}` });

  it("show the Claims Desk's live values on the seed: exceptions 2, awaiting 2, open disputes 3, past SLA 1", async () => {
    expect(await desk(make())).toEqual([2, 2, 3, 1]);
  });
  it("leave lines on a void claim out of 'awaiting a decision' and 'exceptions'", async () => {
    const svc = make();
    await ingest(svc, "DF-CLM-0622");
    await match(svc, "DF-CLM-0622-L1", "escalated");
    expect(await desk(svc)).toEqual([3, 3, 3, 1]);
    await svc.agents.undo((await voidRun(svc, "DF-CLM-0622")).id, { byPersonId: "ps-mariam" });
    expect(await desk(svc)).toEqual([2, 2, 3, 1]);
  });
  it("count exceptions per line, by each line's latest match result", async () => {
    const svc = make();
    await match(svc, "DN-PG-2291-L4", "escalated");
    expect((await svc.summary()).exceptions).toBe(2);
    await match(svc, "DN-PG-2291-L5", "straight_through");
    expect((await svc.summary()).exceptions).toBe(1);
  });
  it("refuse to void a claim that has a decided amount or an open dispute", async () => {
    const svc = make();
    await ingest(svc, "DF-CLM-0623");
    await svc.claims.decideLine({ lineId: "DF-CLM-0623-L1", action: "accept", amount: 1_000, by: mariam });
    const decided = await voidRun(svc, "DF-CLM-0623");
    await expect(svc.agents.undo(decided.id, { byPersonId: "ps-mariam" })).rejects.toMatchObject({ code: "invalid_state", message: "DF-CLM-0623 already has decisions on its lines, so it cannot be voided." });
    await ingest(svc, "DF-CLM-0624");
    await svc.claims.decideLine({ lineId: "DF-CLM-0624-L1", action: "dispute", amount: 1_000, by: mariam, dispute: { reason: "over_claim", slaDays: 10 } });
    const disputed = await voidRun(svc, "DF-CLM-0624");
    await refusedWith(svc.agents.undo(disputed.id, { byPersonId: "ps-mariam" }), "invalid_state");
    expect([(await svc.claims.get("DF-CLM-0623"))?.status, (await svc.claims.get("DF-CLM-0624"))?.status]).toEqual(["open", "open"]);
    intact(svc);
  });
});

describe(`${f.name} services: configuration (rebase T1.3)`, () => {
  const leena = { byPersonId: "ps-leena" };
  const catchAll: Omit<DirectoryRow, "id"> = {
    key: "", processScope: "all", position: "key_account_lead", roleType: "primary", personId: "ps-meera", legalEntityId: null, salesUnitId: "su-central", principalId: null, customerGroup: null, outletClass: null,
    customerChain: null, customerAccountId: null, priority: 200, effectiveFrom: "2026-01-01T00:00:00+04:00", effectiveTo: null, status: "active", source: "manual", notes: "Central backup"
  };
  it("reads every row or only those in force, as copies", async () => {
    const svc = make();
    expect((await svc.config.list("activityTypes")).length).toBe(15);
    expect((await svc.config.list("activityTypes", { activeOnly: true })).map((t) => t.id)).not.toContain("at-loyalty");
    const lean = (await svc.config.list("approvalRules")).filter((r) => r.preset === "lean");
    expect(lean).toHaveLength(9);
    const p = await svc.config.get("policySettings", "pol-routing-preset");
    expect(p?.value).toBe("governed");
    (p as { value: unknown }).value = "lean";
    expect((await svc.config.get("policySettings", "pol-routing-preset"))?.value).toBe("governed");
    expect(await svc.config.get("legalEntities", "le-nope")).toBeNull();
  });
  it("adds a directory row that closes the coverage gap, names it by its key, and logs who did it", async () => {
    const svc = make();
    const asOf = "2026-09-24T09:00:00+04:00";
    expect(coverageReport(svc.debugWorld(), asOf).gaps).toHaveLength(9);
    const row = await svc.config.save("approverDirectory", catchAll, { ...leena, note: "Covers Central traditional trade, food service and e-commerce" });
    expect([row.id, row.key]).toEqual(["dir-22", "DIR-22"]);
    expect(coverageReport(svc.debugWorld(), asOf).gaps).toEqual([]);
    const [entry] = await svc.activity.list({ limit: 1 });
    expect(entry).toMatchObject({ action: "directoryRow.created", recordRef: { kind: "directoryRow", id: "dir-22" }, summary: "Added approver directory row DIR-22", actor: { kind: "human", personId: "ps-leena" }, note: "Covers Central traditional trade, food service and e-commerce" });
    await svc.config.save("approverDirectory", { ...row, priority: 150 }, leena);
    expect((await svc.config.get("approverDirectory", "dir-22"))?.priority).toBe(150);
    intact(svc);
  });
  it("refuses a bad row with nothing stored: an unknown person, an off-list value, a taken code, a missing field", async () => {
    const svc = make();
    const before = svc.debugWorld();
    await refusedWith(svc.config.save("approverDirectory", { ...catchAll, personId: "ps-nobody" }, leena), "invalid_input");
    await refusedWith(svc.config.save("approverDirectory", { ...catchAll, customerGroup: "luxury" as never }, leena), "invalid_input");
    await refusedWith(svc.config.save("approverDirectory", { ...catchAll, key: "DIR-01" }, leena), "invalid_input");
    await refusedWith(svc.config.save("legalEntities", { code: "LE-01", name: "Twin", country: "AE", currency: "AED", defaultTaxClass: "standard", status: "active" }, leena), "invalid_input");
    await refusedWith(svc.config.save("legalEntities", { code: "LE-02", name: "Nowhere", country: "AE", currency: "AED", defaultTaxClass: "luxury", status: "active" }, leena), "invalid_input");
    const { notes: _notes, ...noNotes } = catchAll;
    await refusedWith(svc.config.save("approverDirectory", noNotes as never, leena), "invalid_input");
    await refusedWith(svc.config.save("salesUnits", { id: "su-west", code: "SU-W", name: "West", unitType: "region", legalEntityId: "le-main", status: "active" }, leena), "not_found");
    expect(svc.debugWorld()).toEqual(before);
  });
  it("runs the hub's directory and delegation checks on save: duplicates, overlapping covers, covers for nothing, and no status edits", async () => {
    const svc = make();
    const before = svc.debugWorld();
    const dlg = (await svc.config.get("delegations", "dlg-01"))!;
    const { id: _id, ...fresh } = dlg;
    // The same position, role type, scope and person as DIR-01.
    const dir01 = (await svc.config.get("approverDirectory", "dir-01"))!;
    await refusedWith(svc.config.save("approverDirectory", { ...catchAll, personId: dir01.personId, salesUnitId: dir01.salesUnitId, customerGroup: dir01.customerGroup, priority: dir01.priority, key: "DIR-30" }, leena), "invalid_input");
    // A second cover for Nadia as Sales Unit Head inside the first one's dates.
    await refusedWith(svc.config.save("delegations", { ...fresh, toPersonId: "ps-tariq" }, leena), "invalid_input");
    // Hessa holds no Key Account Lead row, so there is nothing for anyone to cover.
    await refusedWith(svc.config.save("delegations", { ...fresh, fromPersonId: "ps-hessa", position: "key_account_lead", salesUnitId: null }, leena), "invalid_input");
    // Status changes go through cancel (with a note), never a save; a new cover starts planned or active.
    await refusedWith(svc.config.save("delegations", { ...dlg, status: "cancelled" }, leena), "invalid_input");
    await refusedWith(svc.config.save("delegations", { ...fresh, status: "ended", startDate: "2026-11-01T00:00:00+04:00", endDate: "2026-11-05T00:00:00+04:00" }, leena), "invalid_input");
    expect(svc.debugWorld()).toEqual(before);
    // A cover after the first one ends is fine, and editing a cover's dates keeps its status.
    const later = await svc.config.save("delegations", { ...fresh, startDate: "2026-11-01T00:00:00+04:00", endDate: "2026-11-05T00:00:00+04:00" }, leena);
    expect(later.status).toBe("planned");
    expect((await svc.config.save("delegations", { ...dlg, endDate: "2026-10-20T00:00:00+04:00" }, leena)).status).toBe("planned");
    intact(svc);
  });
  it("retires instead of deleting, and brings a row back", async () => {
    const svc = make();
    const n = (await svc.config.list("approverDirectory")).length;
    await refusedWith(svc.config.retire("approverDirectory", "dir-13", { ...leena, note: " " }), "invalid_input");
    const retired = await svc.config.retire("approverDirectory", "dir-13", { ...leena, note: "Left the company" });
    expect(retired.status).toBe("retired");
    expect((await svc.config.list("approverDirectory")).length).toBe(n);
    expect((await svc.config.list("approverDirectory", { activeOnly: true })).map((r) => r.id)).not.toContain("dir-13");
    await refusedWith(svc.config.retire("approverDirectory", "dir-13", { ...leena, note: "Again" }), "invalid_state");
    expect((await svc.config.restore("approverDirectory", "dir-13", leena)).status).toBe("active");
    expect((await svc.config.retire("disputeRoutes", "drt-other", { ...leena, note: "Use a named reason" })).active).toBe(false);
    expect((await svc.config.retire("delegations", "dlg-01", { ...leena, note: "Not travelling" })).status).toBe("cancelled");
    await refusedWith(svc.config.restore("delegations", "dlg-01", leena), "invalid_state");
    expect((await svc.activity.list({ limit: 4 })).map((a) => a.action)).toEqual(["delegation.retired", "disputeRoute.retired", "directoryRow.restored", "directoryRow.retired"]);
    intact(svc);
  });
  it("switches the approval preset with its controls in one write, and keeps locked keys fixed", async () => {
    const svc = make();
    const value = async (key: string) => (await svc.config.list("policySettings")).find((p) => p.key === key)?.value;
    const n = (await svc.activity.list()).length;
    await svc.config.setPolicy("routing.preset", "reference", leena);
    expect([await value("routing.preset"), await value("routing.noMatch"), await value("routing.sod")]).toEqual(["reference", "skip", "off"]);
    expect((await svc.activity.list()).length - n).toBe(1);
    expect((await svc.activity.list({ limit: 1 }))[0]?.summary).toBe("Switched the approval preset to Reference (no match: skip; segregation of duties: off)");
    await svc.config.setPolicy("sla.approvalDays", 5, leena);
    expect(await value("sla.approvalDays")).toBe(5);
    await refusedWith(svc.config.setPolicy("sla.approvalDays", 2.5, leena), "invalid_input");
    await refusedWith(svc.config.setPolicy("routing.noMatch", "maybe" as never, leena), "invalid_input");
    await refusedWith(svc.config.setPolicy("settler.mayApprovePosting", true, leena), "invalid_state");
    intact(svc);
  });
  it("logs notices to the outbox in one write", async () => {
    const svc = make();
    const notice = { ruleId: "ntf-02", event: "level_pending" as const, recipientPersonId: "ps-khalid", recipientLabel: "Khalid Nasser", channel: "in_app" as const, subject: "Level 2 approval pending", body: "PRM-2026-0174", record: { flow: "promotions", id: "PRM-2026-0174" }, at: "2026-09-24T09:00:00+04:00", status: "sent" as const };
    const out = await svc.config.logNotifications([notice, { ...notice, recipientPersonId: "ps-grace", recipientLabel: "Grace Mathew" }], { kind: "agent", agent: "deadline_shepherd" });
    expect(out.map((x) => x.id)).toEqual(["NL-0001", "NL-0002"]);
    expect((await svc.activity.list({ limit: 1 }))[0]).toMatchObject({ action: "notification.logged", recordRef: { kind: "notification", id: "NL-0001" }, summary: "Logged 2 notices: Level 2 approval pending" });
    await refusedWith(svc.config.logNotifications([], { kind: "agent", agent: "deadline_shepherd" }), "invalid_input");
    await refusedWith(svc.config.logNotifications([{ ...notice, recipientPersonId: "ps-nobody" }], { kind: "agent", agent: "deadline_shepherd" }), "invalid_input");
    intact(svc);
  });
});

describe(`${f.name} services: editable masters (rebase T1.4)`, () => {
  const leena = { byPersonId: "ps-leena" };
  it("edits a customer account's scope, a principal's posting fields and a person's status, one activity entry each", async () => {
    const svc = make();
    const asOf = "2026-09-24T09:00:00+04:00";
    const acct = await svc.masters.update("retailPartners", "rp-souqline", { salesUnitId: "su-central", customerGroup: "food_service" }, { ...leena, note: "Moved to the Central desk" });
    expect([acct.salesUnitId, acct.customerGroup, acct.name]).toEqual(["su-central", "food_service", "Souqline Cash & Carry"]);
    expect((await svc.activity.list({ limit: 1 }))[0]).toMatchObject({
      action: "retailPartner.updated", recordRef: { kind: "retailPartner", id: "rp-souqline" }, summary: "Updated customer account Souqline Cash & Carry: sales unit Central, customer group Food Service", note: "Moved to the Central desk"
    });
    const halden = await svc.masters.update("principals", "pr-halden", { fundAccount: null, workspaceAccess: false }, leena);
    expect([halden.fundAccount, halden.workspaceAccess, halden.originCountry]).toEqual([null, false, "GB"]);
    // Hamad has left; marking him active again is a status edit (his South row then wins over Salma at priority 120).
    expect(coverageReport(svc.debugWorld(), asOf).gaps).toHaveLength(9);
    const southL3 = () => simulateRouting({ initiatorId: "ps-rania", principalId: "pr-halden", customerAccountId: "rp-dunefresh", cofundingPct: 60, amount: 420_000 }, svc.debugWorld(), asOf).levels[2];
    expect(southL3()).toMatchObject({ rowIds: ["dir-14"], approvers: [{ personId: "ps-salma" }] });
    expect((await svc.masters.update("people", "ps-hamad", { status: "active" }, leena)).status).toBe("active");
    expect((await svc.masters.person("ps-hamad"))?.status).toBe("active");
    expect(southL3()).toMatchObject({ rowIds: ["dir-13"], approvers: [{ personId: "ps-hamad" }] });
    expect((await svc.activity.list({ limit: 3 })).map((a) => a.action)).toEqual(["person.updated", "principal.updated", "retailPartner.updated"]);
    intact(svc);
  });
  it("refuses a field outside the editable set, an off-list value, an unknown unit and a no-op, with nothing stored", async () => {
    const svc = make();
    const before = svc.debugWorld();
    await refusedWith(svc.masters.update("principals", "pr-halden", { name: "Renamed" } as never, leena), "invalid_input");
    await refusedWith(svc.masters.update("retailPartners", "rp-palmgate", { customerGroup: "luxury" as never }, leena), "invalid_input");
    await refusedWith(svc.masters.update("retailPartners", "rp-palmgate", { salesUnitId: "su-west" }, leena), "invalid_input");
    await refusedWith(svc.masters.update("people", "ps-leena", { contactRole: "finance" }, leena), "invalid_input");
    await refusedWith(svc.masters.update("people", "ps-hamad", { status: "left" }, leena), "invalid_state");
    await refusedWith(svc.masters.update("principals", "pr-nobody", { taxApplicable: false }, leena), "not_found");
    expect(svc.debugWorld()).toEqual(before);
  });
});

describe(`${f.name} services: claim packs, learning, agents, activity`, () => {
  it("submits, confirms and pays the Summer Chill pack; a principal can dispute another pack", async () => {
    const svc = make();
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 444_200 });
    expect((await svc.claimPacks.confirm("CP-2026-014", { byPersonId: "ps-daniel" })).statementNo).toBe("SOA-2026-014");
    const pay = await svc.claimPacks.recordPayment("CP-2026-014", { byPersonId: "ps-mariam", amount: 444_200, reference: "HB-PAY-90117", proofDocumentName: "HB-PAY-90117.pdf" });
    expect(pay.id).toBe("PAY-2026-012");
    expect((await svc.claimPacks.get("CP-2026-014"))?.status).toBe("paid");
    const draft = await svc.claimPacks.draft({ principalId: "pr-orchardline", promotionIds: ["PRM-2026-0137"], cadence: "monthly", periodStart: "2026-07-01T00:00:00+04:00", periodEnd: "2026-08-31T00:00:00+04:00", narrativeId: null }, { kind: "agent", agent: "principal_reporter" });
    await svc.claimPacks.submit(draft.id, { byPersonId: "ps-mariam", amount: 109_950 });
    const d = await svc.claimPacks.dispute(draft.id, { byPersonId: "ps-claire", amount: 2_200, reason: "over_claim", body: "Two sessions lack photos", slaDays: 10 });
    expect([d.claimPackId, (await svc.claimPacks.get(draft.id))?.status]).toEqual([draft.id, "disputed"]);
    await refusedWith(svc.claimPacks.draft({ principalId: "pr-halden", promotionIds: ["PRM-2026-0137"], cadence: "monthly", periodStart: "2026-07-01T00:00:00+04:00", periodEnd: "2026-07-31T00:00:00+04:00", narrativeId: null }, mariam), "invalid_input");
    intact(svc);
  });
  it("keeps a promotion in one live claim pack at a time", async () => {
    const svc = make();
    const again = { principalId: "pr-halden", promotionIds: ["PRM-2026-0142"], cadence: "per_promotion" as const, periodStart: "2026-07-01T00:00:00+04:00", periodEnd: "2026-08-31T00:00:00+04:00", narrativeId: null };
    await expect(svc.claimPacks.draft(again, mariam)).rejects.toMatchObject({ code: "invalid_state", message: "PRM-2026-0142 is already in claim pack CP-2026-014." });
    await svc.agents.undo("AR-PRP-CP-2026-014", { byPersonId: "ps-mariam" });
    expect((await svc.claimPacks.draft(again, mariam)).promotionIds).toEqual(["PRM-2026-0142"]);
    await refusedWith(svc.claimPacks.draft({ ...again, principalId: "pr-verdalia", promotionIds: ["PRM-2026-0135"], periodEnd: "2026-08-15T00:00:00+04:00" }, mariam), "invalid_state");
    intact(svc);
  });
  it("stores AI outputs, finalises a review, logs runs idempotently, updates a policy and undoes the planner's draft", async () => {
    const svc = make();
    const ai = await svc.learning.saveAiOutput({ kind: "approval_brief", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, tag: "AI + rules", state: "ready", model: "gemini-3.8-flash", basis: "plan and envelope", generatedAt: DEMO_DESIGN_NOW, text: "Approve with note.", textAr: null }, { kind: "agent", agent: "next_cycle_planner" });
    expect(ai.id).toBe("AI-N-0001");
    expect((await svc.learning.finaliseScorecard("SC-PRM-2026-0137", { byPersonId: "ps-rania" })).status).toBe("final");
    const input = { agent: "evidence_chaser" as const, trigger: { kind: "clock" as const, event: "tick" }, inputs: {}, actions: ["Nudged"], recordsTouched: [{ kind: "promotion" as const, id: "PRM-2026-0149" }], policyApplied: {}, confidence: null, outcome: "done" as const, escalatedTo: null, undo: null, model: null, tokens: null, idempotencyKey: "evidence_chaser:PRM-2026-0149:tick-1", at: DEMO_DESIGN_NOW, note: "Nudged Mirdif" };
    const first = await svc.agents.logRun(input);
    const before = svc.debugWorld().activity.length;
    expect((await svc.agents.logRun(input)).id).toBe(first.id);
    expect(svc.debugWorld().activity.length).toBe(before);
    expect((await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { valueLimit: 100_000 } })).values).toEqual({ minConfidence: 0.9, valueLimit: 100_000 });
    await svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" });
    expect((await svc.promotions.get("PRM-2027-0007"))?.status).toBe("withdrawn");
    await refusedWith(svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" }), "invalid_state");
    await refusedWith(svc.agents.undo("AR-INT-DN-PG-2291", { byPersonId: "ps-mariam" }), "invalid_state");
    intact(svc);
  });
  it("undoes only what it can: supported kinds change state; the rest are refused and change nothing", async () => {
    const svc = make();
    const runWith = (kind: UndoKind, target: AgentRun["recordsTouched"][number], key: string) =>
      svc.agents.logRun({ agent: "claim_intake", trigger: { kind: "manual", event: "test" }, inputs: {}, actions: [], recordsTouched: [target], policyApplied: {}, confidence: null, outcome: "done", escalatedTo: null, undo: { kind, target }, model: null, tokens: null, idempotencyKey: key, at: DEMO_DESIGN_NOW, note: `Test ${kind}` });
    await svc.claims.ingestDocument({ documentNumber: "DF-CLM-0621", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "DF-CLM-0621.xlsx", documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0621-1", periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
    const voidRun = await runWith("void_claim", { kind: "claim", id: "DF-CLM-0621" }, "t-void");
    // Supported: each changes its target and marks the run undone.
    expect((await svc.agents.undo(voidRun.id, { byPersonId: "ps-mariam" })).undoneAt).toBe(DEMO_DESIGN_NOW);
    expect((await svc.claims.get("DF-CLM-0621"))?.status).toBe("void");
    // D55: the overnight Settler run reopens the three lines it cleared (DN-PG-2291 is unlinked, at matching); nothing else moves.
    const settlementsBefore = JSON.stringify(svc.debugWorld().settlements);
    await svc.agents.undo("AR-SET-DN-PG-2291", { byPersonId: "ps-mariam" });
    const reopened = svc.debugWorld().claimLines.filter((l) => ["DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3"].includes(l.id));
    expect(reopened.map((l) => [l.acceptedAmount, l.match?.decidedBy ?? null, l.match?.decidedAt ?? null])).toEqual([[0, null, null], [0, null, null], [0, null, null]]);
    expect(JSON.stringify(svc.debugWorld().settlements)).toBe(settlementsBefore);
    await refusedWith(svc.agents.undo("AR-SET-DN-PG-2291", { byPersonId: "ps-mariam" }), "invalid_state");
    await svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" });
    expect((await svc.promotions.get("PRM-2027-0007"))?.status).toBe("withdrawn");
    await svc.agents.undo("AR-PRP-CP-2026-014", { byPersonId: "ps-mariam" });
    expect((await svc.claimPacks.get("CP-2026-014"))?.status).toBe("withdrawn");
    await svc.promotions.setHold("PRM-2026-0172", { hold: true, reason: "Above the hold share.", by: { kind: "agent", agent: "budget_guardian" } });
    const holdRun = await runWith("release_hold", { kind: "promotion", id: "PRM-2026-0172" }, "t-hold");
    await svc.agents.undo(holdRun.id, { byPersonId: "ps-arjun" });
    expect((await svc.promotions.get("PRM-2026-0172"))?.hold).toBeNull();
    await refusedWith(svc.agents.undo((await runWith("release_hold", { kind: "promotion", id: "PRM-2026-0172" }, "t-hold-2")).id, { byPersonId: "ps-arjun" }), "invalid_state");
    // Unsupported: refused, and neither the run, the target nor the log changes.
    // Reopen refuses a line the Settler did not clear, and changes nothing.
    {
      const run = await runWith("reopen_line", { kind: "claimLine", id: "DN-PG-2291-L4" }, "t-reopen-l4");
      const before = svc.debugWorld();
      await expect(svc.agents.undo(run.id, { byPersonId: "ps-mariam" })).rejects.toMatchObject({ code: "invalid_state", message: "DN-PG-2291-L4 is not the Settler's decision (anymore); decide it on the record." });
      expect(svc.debugWorld()).toEqual(before);
    }
    const unsupported: Array<[UndoKind, AgentRun["recordsTouched"][number]]> = [
      ["release_hold", { kind: "claim", id: "DN-PG-2291" }],
      ["reopen_window", { kind: "storeReadiness", id: "RD-2026-0153-jvc" }],
      ["discard_draft", { kind: "claim", id: "DN-PG-2291" }]
    ];
    for (const [kind, target] of unsupported) {
      const run = await runWith(kind, target, `t-${kind}-${target.kind}`);
      const before = svc.debugWorld();
      await expect(svc.agents.undo(run.id, { byPersonId: "ps-mariam" })).rejects.toMatchObject({ code: "invalid_state", message: "This action has no automatic undo yet." });
      const after = svc.debugWorld();
      expect(after.agentRuns.find((r) => r.id === run.id)?.undoneAt, kind).toBeNull();
      expect(after, kind).toEqual(before);
    }
    expect([...SUPPORTED_UNDO_KINDS].sort()).toEqual(["discard_draft", "release_hold", "reopen_line", "reverse_settlement", "void_claim"]);
    intact(svc);
  });
  it("holds a plan in progress for the Budget Guardian and refuses to submit it until the hold is released (2F)", async () => {
    const svc = make();
    const guardian: Actor = { kind: "agent", agent: "budget_guardian" };
    const held = await svc.promotions.setHold("PRM-2026-0172", { hold: true, reason: "This plan takes the envelope to 104% of its cap.", by: guardian });
    expect(held.hold).toEqual({ at: DEMO_DESIGN_NOW, by: guardian, reason: "This plan takes the envelope to 104% of its cap." });
    await expect(svc.tradeActivities.submit("PRM-2026-0172", { byPersonId: "ps-rania" })).rejects.toMatchObject({ code: "invalid_state", message: "Ramadan Suhoor Bars is held by the Budget Guardian: This plan takes the envelope to 104% of its cap. Release the hold before submitting." });
    await refusedWith(svc.promotions.setHold("PRM-2026-0172", { hold: true, reason: "Again.", by: guardian }), "invalid_state");
    await refusedWith(svc.promotions.setHold("PRM-2026-0142", { hold: true, reason: "Approved plans are locked.", by: guardian }), "invalid_state");
    await svc.promotions.setHold("PRM-2026-0172", { hold: false, reason: "Back under the hold share.", by: guardian });
    // Rebase Phase 2: Ramadan Suhoor Bars is the principal's return (seed S2), so its resubmit runs the levels again from level 1.
    expect((await svc.tradeActivities.submit("PRM-2026-0172", { byPersonId: "ps-rania" })).status).toBe("pending_authority");
    expect((await svc.activity.list({ recordRef: { kind: "promotion", id: "PRM-2026-0172" }, limit: 3 })).map((a) => a.action)).toEqual(["activity.submitted", "promotion.hold_released", "promotion.held"]);
    intact(svc);
  });
  it("pins a nudge on a planned visit only, as the agent (2F)", async () => {
    const svc = make();
    const v = await svc.execution.nudgeVisit("VS-2026-0149-mirdif", { agent: "evidence_chaser", text: "Visit due today and no photo yet." });
    expect(v.nudges).toEqual([{ at: DEMO_DESIGN_NOW, agent: "evidence_chaser", text: "Visit due today and no photo yet." }]);
    expect((await svc.activity.list({ limit: 1 }))[0]).toMatchObject({ action: "visit.nudged", actor: { kind: "agent", agent: "evidence_chaser" }, summary: "Nudged Joel Fernandes about Palmgate Mirdif (simulated message)" });
    await refusedWith(svc.execution.nudgeVisit("VS-2026-0149-mirdif", { agent: "evidence_chaser", text: "  " }), "invalid_input");
    intact(svc);
  });
  it("validates a policy edit and keeps the Guardian's shares and the envelope thresholds as one source (M3)", async () => {
    const svc = make();
    await svc.agents.updatePolicy("ap-budget-guardian", { byPersonId: "ps-leena", values: { warnPct: 0.85 } });
    expect(await svc.masters.policy()).toMatchObject({ envelopeWarnPct: 0.85, envelopeHoldPct: 1 });
    await refusedWith(svc.agents.updatePolicy("ap-budget-guardian", { byPersonId: "ps-leena", values: { warnPct: 1.2 } }), "invalid_input");
    await refusedWith(svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { valueLimit: -1 } }), "invalid_input");
    await refusedWith(svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { speed: 3 } }), "invalid_input");
    expect((await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", enabled: false })).enabled).toBe(false);
    expect((await svc.activity.list({ limit: 1 }))[0].summary).toBe("Switched the Straight-Through Settler off");
    expect((await svc.masters.policy()).envelopeWarnPct).toBe(0.85);
    intact(svc);
  });
  it("offers no seeded undo that would be refused", () => {
    const runs = make().debugWorld().agentRuns;
    expect(runs.filter((r) => r.undo !== null && !SUPPORTED_UNDO_KINDS.has(r.undo.kind)).map((r) => r.id)).toEqual([]);
    expect(runs.filter((r) => r.agent === "exception_worker").map((r) => r.undo)).toEqual([null, null, null, null, null, null]);
  });
  it("appends one activity entry per write, persists across reloads, notifies subscribers and resets to the seed", async () => {
    const svc = make();
    const heard: string[][] = [];
    svc.subscribe((c) => heard.push(c.collections));
    const before = (await svc.activity.list()).length;
    await svc.activity.append({ actor: rania, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-0142" }, summary: "Called Faisal", note: null });
    const sent = (await svc.tradeActivities.submit("PRM-2026-0174", { byPersonId: "ps-rania" })).tradeActivity.stageCode;
    const log = await svc.activity.list({ limit: 2 });
    expect([(await svc.activity.list()).length - before, log[0].action]).toEqual([2, "activity.submitted"]);
    expect(heard[0]).toEqual(["activity"]);
    expect(heard[1]).toContain("promotions");
    expect((await (await f.reopen(svc, DEMO_DESIGN_NOW)).promotions.get("PRM-2026-0174"))?.tradeActivity?.stageCode).toBe(sent);
    await svc.reset();
    // The demo restores its seed; the Kissflow services re-read Kissflow, where nothing is ever deleted.
    const expected = f.resetRestoresSeed ? "ACT.REQ" : sent;
    expect((await svc.promotions.get("PRM-2026-0174"))?.tradeActivity?.stageCode).toBe(expected);
    expect((await (await f.reopen(svc, DEMO_DESIGN_NOW)).promotions.get("PRM-2026-0174"))?.tradeActivity?.stageCode).toBe(expected);
    expect((await svc.summary()).openClaims).toBe(3);
    intact(svc);
  });
});

describe(`${f.name} services: the trade activity on the Phase 2 graph (rebase T2.3)`, () => {
  const RH = "PRM-2027-0007";
  const by = (personId: string) => ({ byPersonId: personId });
  const codeOf = async (svc: TestServices, id: string) => (await svc.tradeActivities.get(id))?.tradeActivity.stageCode;
  /** Act 7 up to the principal: submit (Governed: funds review at 97%), funds, then the four levels of record. */
  async function toPrincipal(svc: TestServices): Promise<void> {
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    for (const approver of ["ps-farah", "ps-khalid", "ps-nadia", "ps-tariq"]) await svc.tradeActivities.approve(RH, by(approver));
  }

  it("runs Act 7 on the new backbone: funds review, levels 1–4 with names, the principal after the internal chain, Approved", async () => {
    const svc = make();
    const submitted = await svc.tradeActivities.submit(RH, by("ps-rania"));
    expect([submitted.tradeActivity.stageCode, submitted.stage, submitted.status, submitted.revision]).toEqual(["ACT.FUNDS", "approve", "pending_funds", 0]);
    expect(submitted.tradeActivity.levels.map((l) => l.approverIds)).toEqual([["ps-farah"], ["ps-khalid"], ["ps-nadia"], ["ps-tariq"]]);
    expect(submitted.tradeActivity.routing?.explanation).toBe("Funds review; L1 Key Account Lead: Farah Mansour; L2 Sales Manager: Khalid Nasser; L3 Sales Unit Head: Nadia Khoury; L4 Commercial Director: Tariq Al Mansoori; Principal approval");
    expect((await svc.tradeActivities.myTasks("ps-arjun")).map((p) => p.id)).toContain(RH);
    expect((await svc.tradeActivities.myTasks("ps-farah")).map((p) => p.id)).not.toContain(RH);
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    expect(await codeOf(svc, RH)).toBe("ACT.L1");
    expect((await svc.tradeActivities.list({ assigneeId: "ps-farah" })).map((p) => p.id)).toEqual([RH]);
    // Only the approver of record holds the level.
    await expect(svc.tradeActivities.approve(RH, by("ps-khalid"))).rejects.toMatchObject({ code: "invalid_state", message: expect.stringContaining("Khalid Nasser is not an approver of record for level 1") });
    for (const [approver, next] of [["ps-farah", "ACT.L2"], ["ps-khalid", "ACT.L3"], ["ps-nadia", "ACT.L4"], ["ps-tariq", "ACT.PRINCIPAL"]] as const) {
      const p = await svc.tradeActivities.approve(RH, by(approver));
      expect([p.tradeActivity.stageCode, p.status]).toEqual([next, "pending_authority"]);
    }
    const p = await svc.tradeActivities.get(RH);
    expect(p?.tradeActivity.levels.map((l) => l.approvedById)).toEqual(["ps-farah", "ps-khalid", "ps-nadia", "ps-tariq"]);
    expect((await svc.tradeActivities.myTasks("ps-daniel")).map((x) => x.id)).toEqual([RH]);
    const approved = await svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "approve" });
    expect([approved.tradeActivity.stageCode, approved.stage, approved.status, approved.tradeActivity.principalDecision?.outcome]).toEqual(["ACT.APPROVED", "publish", "approved", "approved"]);
    // The notices the rules send on each arrival, in the outbox of the same writes.
    const notices = svc.debugWorld().notificationLog.filter((n) => n.record.id === RH).map((n) => [n.event, n.recipientPersonId]);
    expect(notices).toEqual([["level_pending", "ps-farah"], ["level_pending", "ps-khalid"], ["level_pending", "ps-nadia"], ["level_pending", "ps-tariq"], ["principal_approval_needed", "ps-daniel"]]);
    expect((await svc.activity.list({ recordRef: { kind: "promotion", id: RH }, limit: 3 })).map((a) => a.action)).toEqual(["activity.principal_approved", "activity.l4_approved", "activity.l3_approved"]);
    intact(svc);
  });

  it("reads Act 7's decisions of record from the levels, the funds review and the principal, timed, after a fresh read (close fix-B, D113)", async () => {
    // Each decision on its own instant: funds review at the design instant, then a level every half day, the principal last.
    const t = (days: number) => addDays(DEMO_DESIGN_NOW, days);
    let svc = make();
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    const steps = [["ps-farah", 0.5], ["ps-khalid", 1], ["ps-nadia", 1.5], ["ps-tariq", 2.5]] as const;
    for (const [approver, day] of steps) {
      svc = await f.reopen(svc, t(day));
      await svc.tradeActivities.approve(RH, by(approver));
    }
    svc = await f.reopen(svc, t(3));
    await svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "approve" });
    const w = (await f.reopen(svc, t(3))).debugWorld();
    const p = w.promotions.find((x) => x.id === RH);
    if (p === undefined) throw new Error(RH);
    const who = (d: DecisionOfRecord) => (d.by?.kind === "human" ? d.by.personId : null);
    expect(decisionsOfRecord(p, w).map((d) => [d.step, d.level, d.outcome, who(d), d.at])).toEqual([
      ["funds", null, "approved", "ps-arjun", t(0)],
      ["level", 1, "approved", "ps-farah", t(0.5)],
      ["level", 2, "approved", "ps-khalid", t(1)],
      ["level", 3, "approved", "ps-nadia", t(1.5)],
      ["level", 4, "approved", "ps-tariq", t(2.5)],
      ["principal", null, "approved", "ps-daniel", t(3)]
    ]);
    // Tariq's level-4 decision reached him when level 3 approved: one day; the plan was approved by the principal.
    expect(authorityDecisionsBy(p, "ps-tariq", w).map((x) => [x.decision.level, x.since, x.decision.at])).toEqual([[4, t(1.5), t(2.5)]]);
    expect(authorityDecisionsBy(p, "ps-farah", w).map((x) => [x.decision.level, x.since])).toEqual([[1, t(0)]]);
    expect(finalApprovalAt(p, w)).toBe(t(3));
  });

  it("keeps a decision of record through a resubmit, after a fresh read: 0172's level 4 and the principal's dispute stay on record (regress-02, D114)", async () => {
    const decided = (w: ReturnType<TestServices["debugWorld"]>) => w.promotions.flatMap((p) => authorityDecisionsBy(p, "ps-tariq", w)).map((x) => [x.decision.level, x.decision.at]).sort();
    let svc = make();
    const before = decided(svc.debugWorld());
    expect(before).toHaveLength(7);
    await svc.tradeActivities.submit("PRM-2026-0172", by("ps-rania"));
    svc = await f.reopen(svc, DEMO_DESIGN_NOW);
    const w = svc.debugWorld();
    expect(decided(w)).toEqual(before);
    const p = w.promotions.find((x) => x.id === "PRM-2026-0172");
    if (p === undefined) throw new Error("PRM-2026-0172");
    expect(p.tradeActivity?.levels.every((l) => l.approvedAt === null)).toBe(true);
    const who = (d: DecisionOfRecord) => (d.by?.kind === "human" ? d.by.personId : null);
    expect(decisionsOfRecord(p, w).map((d) => [d.step, d.level, d.outcome, who(d), d.at])).toEqual([
      ["level", 2, "approved", "ps-khalid", "2026-09-21T14:00:00+04:00"],
      ["level", 4, "approved", "ps-tariq", "2026-09-22T16:00:00+04:00"],
      ["principal", null, "disputed", "ps-claire", "2026-09-23T12:00:00+04:00"]
    ]);
  });

  it("takes a stated line type and a line tax class override, and refuses a class the entity's country does not have (design §2.3)", async () => {
    const svc = make();
    const lines = await svc.promotions.lines(RH);
    const inputs = lines.map((l) => ({ mechanicId: l.mechanicId, skuId: l.skuId, storeId: l.storeId, plannedQty: l.plannedQty, unitRate: l.unitRate, targetQty: l.targetQty, note: l.note }));
    await expect(svc.tradeActivities.update(RH, { lines: [...inputs, { mechanicId: "mech-sampling", skuId: null, storeId: null, plannedQty: 1, unitRate: 20_000, targetQty: null, note: "Iftar tent", taxClass: "luxury" }] }, by("ps-rania"))).rejects.toMatchObject({ code: "invalid_input", message: `Line ${inputs.length + 1}: luxury is not an active tax class for AE.` });
    await svc.tradeActivities.update(RH, { lines: [...inputs, { mechanicId: "mech-sampling", skuId: null, storeId: null, plannedQty: 1, unitRate: 20_000, targetQty: null, note: "Iftar tent", lineType: "lump_sum", taxClass: "zero" }] }, by("ps-rania"));
    const tent = (await svc.promotions.lines(RH)).at(-1);
    expect([tent?.tradeLine?.lineType, tent?.tradeLine?.taxClass, tent?.tradeLine?.taxRatePct, tent?.tradeLine?.taxAmount, tent?.tradeLine?.amountInclTax]).toEqual(["lump_sum", "zero", 0, 0, 20_000]);
    intact(svc);
  });

  it("lets the level-1 approver co-author the plan (routing runs again on a scope edit) and locks it for everyone else", async () => {
    const svc = make();
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    // The initiator no longer holds the step; level 1 does.
    await expect(svc.tradeActivities.update(RH, { objective: "x" }, by("ps-rania"))).rejects.toMatchObject({ code: "invalid_state", message: expect.stringContaining("Rania Aziz does not hold") });
    const edited = await svc.tradeActivities.update(RH, { activity: { cofundingPct: 100 } }, by("ps-farah"));
    expect([edited.tradeActivity.stageCode, edited.tradeActivity.routing?.trigger, edited.tradeActivity.cofundingPct]).toEqual(["ACT.L1", "l1_scope_edit", 100]);
    await svc.tradeActivities.approve(RH, by("ps-farah"));
    await expect(svc.tradeActivities.update(RH, { objective: "x" }, by("ps-khalid"))).rejects.toMatchObject({ code: "invalid_state", message: expect.stringContaining("is locked at") });
    intact(svc);
  });

  it("moves a level past its deadline into the overdue twin, where the escalation may approve (P4)", async () => {
    const svc = make();
    // A person needs the step to submit it into the twin (Kissflow takes the submit only from the holder); Omar is the initiator.
    await expect(svc.tradeActivities.escalate("PRM-2026-0157", { by: { kind: "human", personId: "ps-omar" } })).rejects.toMatchObject({ code: "invalid_state", message: expect.stringContaining("Omar Haddad does not hold") });
    const twin = await svc.tradeActivities.escalate("PRM-2026-0157", { by: { kind: "agent", agent: "deadline_shepherd" } });
    expect([twin.tradeActivity.stageCode, twin.tradeActivity.levels[1]?.slaBreached]).toEqual(["ACT.L2_OD", true]);
    expect(svc.debugWorld().notificationLog.filter((n) => n.record.id === "PRM-2026-0157").map((n) => [n.event, n.recipientPersonId])).toEqual([["escalated", "ps-nadia"], ["escalated", "ps-grace"]]);
    expect((await svc.tradeActivities.myTasks("ps-nadia")).map((p) => p.id)).toContain("PRM-2026-0157");
    const next = await svc.tradeActivities.approve("PRM-2026-0157", by("ps-nadia"));
    expect(next.tradeActivity.levels[1]?.approvedById).toBe("ps-nadia");
    // A level just entered is not overdue: the Shepherd may not move it; an administrator may escalate early.
    await svc.tradeActivities.submit(RH, by("ps-rania"));
    await svc.tradeActivities.approve(RH, by("ps-arjun"));
    await expect(svc.tradeActivities.escalate(RH, { by: { kind: "agent", agent: "deadline_shepherd" } })).rejects.toMatchObject({ code: "invalid_state", message: expect.stringContaining("is not past its deadline") });
    await expect(svc.tradeActivities.escalate(RH, { by: { kind: "agent", agent: "deadline_shepherd" }, early: true })).rejects.toMatchObject({ message: "Only an administrator can escalate a level before its deadline." });
    expect((await svc.tradeActivities.escalate(RH, { by: { kind: "human", personId: "ps-leena" }, early: true })).tradeActivity.stageCode).toBe("ACT.L1_OD");
    intact(svc);
  });

  it("returns to the initiator when the principal disputes, and the resubmit runs the levels again from level 1", async () => {
    const svc = make();
    await toPrincipal(svc);
    await refusedWith(svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "dispute", reason: " " }), "invalid_input");
    await expect(svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-claire", decision: "approve" })).rejects.toMatchObject({ code: "invalid_state" });
    const back = await svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "dispute", reason: "Split the display weeks" });
    expect([back.tradeActivity.stageCode, back.stage, back.status]).toEqual(["ACT.PRINCIPAL_RET", "build", "sent_back"]);
    const again = await svc.tradeActivities.submit(RH, by("ps-rania"));
    expect([again.tradeActivity.stageCode, again.revision, again.tradeActivity.routing?.trigger, again.tradeActivity.routing?.principalStep]).toEqual(["ACT.L1", 1, "principal_return", true]);
    expect(again.tradeActivity.levels.map((l) => l.approvedById)).toEqual([null, null, null, null]);
    for (const approver of ["ps-farah", "ps-khalid", "ps-nadia", "ps-tariq"]) await svc.tradeActivities.approve(RH, by(approver));
    expect((await svc.tradeActivities.principalDecide(RH, { byPersonId: "ps-daniel", decision: "approve" })).tradeActivity.stageCode).toBe("ACT.APPROVED");
    intact(svc);
  });

  it("sends back only to steps the graph offers, and counts the resubmit as a revision", async () => {
    const svc = make();
    await toPrincipal(svc);
    const atL3 = make();
    await atL3.tradeActivities.submit(RH, by("ps-rania"));
    await atL3.tradeActivities.approve(RH, by("ps-arjun"));
    await atL3.tradeActivities.approve(RH, by("ps-farah"));
    await atL3.tradeActivities.approve(RH, by("ps-khalid"));
    await expect(atL3.tradeActivities.sendBack(RH, { byPersonId: "ps-nadia", note: "x", to: "ACT.FUNDS" })).rejects.toMatchObject({ message: expect.stringContaining("can go back to") });
    const l1 = await atL3.tradeActivities.sendBack(RH, { byPersonId: "ps-nadia", note: "Re-check the store list", to: "ACT.L1" });
    expect([l1.tradeActivity.stageCode, l1.tradeActivity.sendBackCount, l1.tradeActivity.levels.map((l) => l.approvedById)]).toEqual(["ACT.L1", 1, [null, null, null, null]]);
    const req = await atL3.tradeActivities.sendBack(RH, { byPersonId: "ps-farah", note: "Fix the dates", to: "ACT.REQ" });
    expect([req.tradeActivity.stageCode, req.stage, req.status]).toEqual(["ACT.REQ", "build", "sent_back"]);
    const resubmitted = await atL3.tradeActivities.submit(RH, by("ps-rania"));
    expect([resubmitted.tradeActivity.stageCode, resubmitted.revision, resubmitted.tradeActivity.routing?.trigger]).toEqual(["ACT.FUNDS", 1, "resubmit"]);
    intact(atL3);
    intact(svc);
  });

  it("takes the terms only at the steps Kissflow takes them (regress-01, D115): sent at Approved, accepted at Customer acceptance by its holder, never for a notify-only customer", async () => {
    const svc = make();
    const rania = { kind: "human" as const, personId: "ps-rania" };
    // Confirm before send: 0161 (Palmgate, portal) with draft terms is not moved on to Customer acceptance.
    await refusedWith(svc.tradeActivities.confirm("PRM-2026-0161", by("ps-rania")), "invalid_state");
    expect((await svc.tradeActivities.get("PRM-2026-0161"))?.tradeActivity.stageCode).toBe("ACT.APPROVED");
    // Sent terms are not accepted at Approved: the customer accepts once the agreement is issued.
    await svc.execution.sendTerms("TT-2026-0161", rania);
    await refusedWith(svc.execution.acceptTerms("TT-2026-0161", { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends" }), "invalid_state");
    expect((await svc.tradeActivities.confirm("PRM-2026-0161", by("ps-rania"))).tradeActivity.stageCode).toBe("ACT.ACCEPT");
    // At Customer acceptance only its holder (the customer account) accepts.
    await refusedWith(svc.execution.acceptTerms("TT-2026-0161", { byPersonId: "ps-rania", slotsCommitted: "Gondola ends" }), "invalid_state");
    expect(await svc.execution.acceptTerms("TT-2026-0161", { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends" })).toMatchObject({ status: "accepted" });
    // On hold: TT-2026-0158 (Dunefresh, sent) waits at On hold; it is not accepted there.
    await refusedWith(svc.execution.acceptTerms("TT-2026-0158", { byPersonId: svc.debugWorld().retailPartners.find((r) => r.id === "rp-dunefresh")?.contactId ?? "", slotsCommitted: "Aisle 4" }), "invalid_state");
    // Notify-only: 0161 made a Souqline-style notify-only activity records no acceptance, and its terms are sent at Approved only.
    const notify = f.makeWith((w) => {
      const p = w.promotions.find((x) => x.id === "PRM-2026-0161");
      if (p?.tradeActivity !== undefined) p.tradeActivity.customerEngagement = "notify_only";
    });
    await notify.execution.sendTerms("TT-2026-0161", rania);
    await expect(notify.execution.acceptTerms("TT-2026-0161", { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends" })).rejects.toMatchObject({ message: expect.stringContaining("notify-only customer") });
    const moved = await notify.tradeActivities.confirm("PRM-2026-0161", by("ps-rania"));
    expect(moved.tradeActivity.stageCode).not.toBe("ACT.ACCEPT");
    await refusedWith(notify.execution.acceptTerms("TT-2026-0161", { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends" }), "invalid_state");
    // A draft left behind Approved can no longer be sent (Kissflow refuses Terms_Published_On there).
    const late = make();
    await late.execution.sendTerms("TT-2026-0161", rania);
    await late.tradeActivities.confirm("PRM-2026-0161", by("ps-rania"));
    await refusedWith(late.execution.sendTerms("TT-2026-0161", rania), "invalid_state");
    intact(svc);
  });

  it("issues the agreement, then runs the optional acceptance and readiness, the customer's hold and resume, into execution", async () => {
    const svc = make();
    await svc.tradeActivities.hold("PRM-2026-0161", { byPersonId: "ps-rania", reason: "Store refit in the first week" });
    // regress-01 (D115): its terms are still a draft, and Kissflow takes them at Approved only: they are sent first.
    await refusedWith(svc.tradeActivities.confirm("PRM-2026-0161", by("ps-rania")), "invalid_state");
    await svc.execution.sendTerms("TT-2026-0161", { kind: "human", personId: "ps-rania" });
    const confirmed = await svc.tradeActivities.confirm("PRM-2026-0161", by("ps-rania"));
    expect([confirmed.tradeActivity.stageCode, confirmed.tradeActivity.agreementIssued, confirmed.tradeActivity.activityStatus]).toEqual(["ACT.ACCEPT", true, "on_hold_by_customer"]);
    const contact = svc.debugWorld().people.find((x) => x.role === "retail" && x.orgId === confirmed.partnerId)?.id ?? "";
    expect((await svc.tradeActivities.accept("PRM-2026-0161", by(contact))).tradeActivity.stageCode).toBe("ACT.HOLD");
    const running = await svc.tradeActivities.resume("PRM-2026-0161", by("ps-rania"));
    // Entering execution sets the proof due date: the end date plus proof.graceDays (5).
    expect([running.tradeActivity.stageCode, running.stage, running.tradeActivity.holdReason, running.tradeActivity.proofDueAt]).toEqual(["ACT.EXEC", "execute", null, addDays(running.end, 5)]);
    expect(svc.debugWorld().notificationLog.filter((n) => n.record.id === "PRM-2026-0161").map((n) => n.event)).toContain("activity_approved");
    // Act 8 on the spine: Palmgate accepts, readiness runs (the type requires it), then execution.
    expect((await svc.tradeActivities.accept("PRM-2026-0152", by("ps-faisal"))).tradeActivity.stageCode).toBe("ACT.READY");
    await refusedWith(svc.tradeActivities.confirmReady("PRM-2026-0152", by("ps-ahmed")), "invalid_state");
    const exec = await svc.tradeActivities.confirmReady("PRM-2026-0152", by("ps-faisal"));
    expect([exec.tradeActivity.stageCode, exec.stage, exec.status]).toEqual(["ACT.EXEC", "execute", "approved"]);
    await refusedWith(svc.tradeActivities.hold("PRM-2026-0142", { byPersonId: "ps-rania", reason: "Too late" }), "invalid_state");
    intact(svc);
  });

  it("ends an activity before approval without deleting it: the initiator withdraws; a never-submitted draft is retired", async () => {
    const svc = make();
    await refusedWith(svc.tradeActivities.withdraw("PRM-2026-0170", { byPersonId: "ps-rania", note: "Not mine" }), "invalid_state");
    const w = await svc.tradeActivities.withdraw("PRM-2026-0170", { byPersonId: "ps-omar", note: "Replaced by the Eid plan" });
    expect([w.tradeActivity.stageCode, w.status, w.tradeActivity.cancellation.cancellationReason]).toEqual(["ACT.CANCELLED", "withdrawn", "Replaced by the Eid plan"]);
    const r = await svc.tradeActivities.retire("PRM-2026-0174", { byPersonId: "ps-leena" });
    expect([r.tradeActivity.stageCode, r.status, r.tradeActivity.cancellation.cancellationReason]).toEqual(["ACT.CANCELLED", "withdrawn", "[RETIRED] rebase phase 2"]);
    expect(svc.debugWorld().notificationLog.filter((n) => n.record.id === "PRM-2026-0174").map((n) => n.event)).toEqual(["draft_retired"]);
    await expect(svc.tradeActivities.retire("PRM-2026-0142", { byPersonId: "ps-leena" })).rejects.toMatchObject({ message: expect.stringContaining("needs the cancellation branch (Phase 4)") });
    expect((await svc.promotions.list()).map((p) => p.id)).toContain("PRM-2026-0174");
    intact(svc);
  });
});
}
