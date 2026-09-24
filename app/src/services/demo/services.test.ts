import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/types";
import { memoryStore, type KeyValueStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { ServiceError } from "../contracts";
import { createDemoServices, type DemoServices } from "./index";

const rania: Actor = { kind: "human", personId: "ps-rania" };
const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const faisal: Actor = { kind: "human", personId: "ps-faisal" };

function make(storage: KeyValueStore = memoryStore()): DemoServices {
  return createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage });
}
function intact(svc: DemoServices): void {
  expect(integrityErrors(svc.debugWorld())).toEqual([]);
}
async function refusedWith(p: Promise<unknown>, code: ServiceError["code"]): Promise<void> {
  await expect(p).rejects.toBeInstanceOf(ServiceError);
  await expect(p).rejects.toMatchObject({ code });
}

describe("demo services: envelopes", () => {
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

describe("demo services: promotions", () => {
  it("creates a draft inside an approved envelope and refuses one outside it (BR1)", async () => {
    const svc = make();
    const input = { name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start: "2027-03-10T00:00:00+04:00", end: "2027-03-20T00:00:00+04:00", seasonalWindowId: "sw-eid-fitr-2027", objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] };
    const p = await svc.promotions.createDraft(input, rania);
    expect(p).toMatchObject({ id: "PRM-2027-0008", status: "draft", stage: "proposal", plannedSpend: 35_000, principalId: "pr-halden", mechanicIds: ["mech-price-off"] });
    expect(p.storeIds).toHaveLength(9);
    await refusedWith(svc.promotions.createDraft({ ...input, brandId: "br-orchard-bars" }, rania), "invalid_input");
    intact(svc);
  });
  it("runs Act 7 on Ramadan Hydration: edit, submit, funds step, authority step, then the plan is locked (BR4)", async () => {
    const svc = make();
    const rh = await svc.promotions.updateDraft("PRM-2027-0007", { partnerCommitment: "14 gondola ends", agreeProposal: true }, rania);
    expect(rh.stage).toBe("budget");
    const submitted = await svc.promotions.submit("PRM-2027-0007", rania);
    expect(submitted).toMatchObject({ status: "pending_funds", stage: "approve", requestedSpend: 610_000 });
    await svc.promotions.approveFunds("PRM-2027-0007", { byPersonId: "ps-arjun", note: "Within envelope after reallocation", next: "authority" });
    const approved = await svc.promotions.approveAuthority("PRM-2027-0007", { byPersonId: "ps-tariq", note: "Approve with note" });
    expect(approved).toMatchObject({ status: "approved", stage: "publish" });
    expect(approved.approvals.map((a) => [a.step, a.decision, a.byId])).toEqual([["funds", "approved_with_note", "ps-arjun"], ["authority", "approved_with_note", "ps-tariq"]]);
    await refusedWith(svc.promotions.updateDraft("PRM-2027-0007", { name: "late change" }, rania), "invalid_state");
    intact(svc);
  });
  it("replaces draft lines, sends back, rejects and advances only forward", async () => {
    const svc = make();
    const p = await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-display", skuId: null, storeId: "st-pg-al-barsha", plannedQty: 4, unitRate: 5_000, targetQty: 1_200, note: null }] }, rania);
    expect([p.plannedSpend, (await svc.promotions.lines("PRM-2026-0172")).length]).toEqual([20_000, 1]);
    expect((await svc.promotions.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer" })).status).toBe("sent_back");
    expect((await svc.promotions.reject("PRM-2026-0166", { byPersonId: "ps-tariq", note: "Overlaps the Ramadan plan" })).status).toBe("rejected");
    await refusedWith(svc.promotions.sendBack("PRM-2026-0163", { byPersonId: "ps-arjun", note: " " }), "invalid_input");
    expect((await svc.promotions.advance("PRM-2026-0137", "closed", rania)).status).toBe("closed");
    await refusedWith(svc.promotions.advance("PRM-2026-0149", "publish", rania), "invalid_state");
    intact(svc);
  });
});

describe("demo services: execution", () => {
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
    intact(svc);
  });
});

describe("demo services: claims, disputes and settlements", () => {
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
    expect((await svc.settlements.markPosted("STL-2026-0319", mariam)).status).toBe("posted");
    await refusedWith(svc.settlements.reverse("STL-2026-0319", mariam), "invalid_state");
    expect((await svc.settlements.reverse("STL-2026-0320", mariam)).status).toBe("reversed");
    expect((await svc.settlements.creditNotes({ settlementId: "STL-2026-0320" }))[0].status).toBe("void");
    intact(svc);
  });
});

describe("demo services: claim packs, learning, agents, activity", () => {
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
  it("appends one activity entry per write, persists across reloads, notifies subscribers and resets to the seed", async () => {
    const storage = memoryStore();
    const svc = make(storage);
    const heard: string[][] = [];
    svc.subscribe((c) => heard.push(c.collections));
    const before = (await svc.activity.list()).length;
    await svc.activity.append({ actor: rania, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-0142" }, summary: "Called Faisal", note: null });
    await svc.promotions.submit("PRM-2026-0174", rania);
    const log = await svc.activity.list({ limit: 2 });
    expect([(await svc.activity.list()).length - before, log[0].action]).toEqual([2, "promotion.submitted"]);
    expect(heard).toEqual([["activity"], ["promotions", "activity"]]);
    expect((await make(storage).promotions.get("PRM-2026-0174"))?.status).toBe("pending_funds");
    await svc.reset();
    expect((await svc.promotions.get("PRM-2026-0174"))?.status).toBe("draft");
    expect((await make(storage).promotions.get("PRM-2026-0174"))?.status).toBe("draft");
    expect((await svc.summary()).openClaims).toBe(3);
  });
});
