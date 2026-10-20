// BR14, write by write: every successful write appends exactly one activity entry; every refusal appends none
// and leaves the whole world as it was. The table must name every write the services expose. It runs on the demo
// services (demo/activity.test.ts) and on the Kissflow services over the simulated Kissflow
// (kissflow/services.contract.test.ts), where each write must also leave exactly one PG Activity Log row in Kissflow.
import { describe, expect, it } from "vitest";
import type { Actor, World } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { ServiceError } from "./contracts";
import { createDemoStore } from "./demo/store";
import { activityWrites, agentWrites, learningWrites } from "./demo/writes-agents";
import { configWrites } from "./demo/writes-config";
import { mastersWrites } from "./demo/writes-masters";
import { executionWrites } from "./demo/writes-field";
import { claimPackWrites, claimWrites, disputeWrites, settlementWrites } from "./demo/writes-money";
import { deductionWrites } from "./demo/writes-deduction";
import { tradeActivityWrites } from "./demo/writes-activity";
import { envelopeWrites, promotionWrites } from "./demo/writes-plan";
import { agreementWrites } from "./demo/writes-agreement";
import type { AgreementInput } from "./contracts";
import type { ServicesFactory, TestServices } from "./factories";
import { approveThrough } from "./approvals.testkit";

const rania: Actor = { kind: "human", personId: "ps-rania" };
/** A Dunefresh deduction nothing matches (Phase 4's claim loop starts from it). */
const retroInput = {
  documentNumber: "DF-CLM-0701", channel: "email" as const, partnerId: "rp-dunefresh", principalId: "pr-halden", statementAmount: 4_200, format: "excel_claim" as const, language: "en" as const, documentName: "DF-CLM-0701.xlsx",
  uploadedBy: { kind: "human" as const, personId: "ps-mariam" }, intakeConfidence: null, intakeSource: "manual" as const,
  lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Tasting stand", retailerRef: "DF-0701-1", periodStart: "2026-09-15T00:00:00+04:00", periodEnd: "2026-09-20T00:00:00+04:00", claimedQty: 2, claimedAmount: 4_200 }]
};
const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const faisal: Actor = { kind: "human", personId: "ps-faisal" };
const arjun: Actor = { kind: "human", personId: "ps-arjun" };
const T = (date: string) => `${date}T00:00:00+04:00`;
/** A Halden × Palmgate renewal from the agreement builder (Phase 5). */
const agreementInput: AgreementInput = {
  byPersonId: "ps-arjun", title: "Halden × Palmgate renewal", kind: "renewal", principalId: "pr-halden", customerAccountId: "rp-palmgate", accountLevel: "chain", settlementAccount: "STA-2001", salesUnitIds: ["su-central"],
  routingSalesUnitId: "su-central", start: T("2026-10-01"), end: T("2027-09-30"), rebateBase: "net_excl_excise", vatBasis: "excluding", annexure: [],
  terms: [{ title: "Loyalty rebate", elementId: "EL-REB-LOYALTY", calcType: "slab", slabFrom: 0, slabTo: null, ratePct: 1, fixedAnnualAmount: null, fundedBy: "principal", sharedPrincipalPct: null, frequency: "monthly" }]
};
const DUN = "AGR-HAL-DUN-001";

type Step = (call: () => Promise<unknown>) => Promise<void>;
/** Set up what the write needs, then pass the one successful call to `once` and the one refused call to `never`. */
type Case = (svc: TestServices, once: Step, never: Step) => Promise<void>;

const draftInput = { name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start: T("2027-03-10"), end: T("2027-03-20"), seasonalWindowId: null, objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] };
const requestInput = { kind: "top_up" as const, principalId: "pr-orchardline", envelopeId: "env-orc-fy27h1", name: "Orchardline FY27 H1 top-up", amount: 100_000, brandIds: ["br-orchard-bars"], periodStart: T("2027-01-01"), periodEnd: T("2027-06-30"), objective: "Ramadan bars", requestedById: "ps-arjun" };
const evidenceInput = { visitId: null, promotionId: "PRM-2026-0149", storeId: "st-pg-mirdif", capturedBy: { kind: "field" as const, personId: "ps-joel" }, lat: 25.218, lng: 55.421, geofence: "inside" as const, photo: { kind: "illustration" as const, seed: "t", display: true, priceTag: "promo" as const, brandHue: 150 }, verdicts: [], source: "pending" as const, aiConfidence: null };
const ingestInput = (documentNumber: string) => ({ documentNumber, partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim" as const, language: "en" as const, channel: "partner_upload" as const, sourceDocumentName: `${documentNumber}.xlsx`, documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai" as const, lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: `${documentNumber}-1`, periodStart: T("2026-08-17"), periodEnd: T("2026-09-13"), claimedQty: 3, claimedAmount: 4_000 }] });
const matchInput = (claimLineId: string) => ({ claimLineId, promotionLineIds: [], erpInvoiceIds: [], evidenceIds: [], duplicateOfLineId: null, agentDecision: "escalated" as const, agentRunId: null, explanationId: null });
const runInput = (idempotencyKey: string, at = DEMO_DESIGN_NOW) => ({ agent: "evidence_chaser" as const, trigger: { kind: "clock" as const, event: "tick" }, inputs: {}, actions: ["Nudged"], recordsTouched: [{ kind: "promotion" as const, id: "PRM-2026-0149" }], policyApplied: {}, confidence: null, outcome: "done" as const, escalatedTo: null, undo: null, model: null, tokens: null, idempotencyKey, at, note: "Nudged Mirdif" });
const aiInput = (id: string) => ({ kind: "approval_brief" as const, recordRef: { kind: "promotion" as const, id }, tag: "AI + rules" as const, state: "ready" as const, model: "gemini-3.8-flash", basis: "plan", generatedAt: DEMO_DESIGN_NOW, text: "Approve with note.", textAr: null });
const dirInput = { key: "DIR-90", processScope: "all" as const, position: "key_account_lead" as const, roleType: "primary" as const, personId: "ps-farah", legalEntityId: null, salesUnitId: "su-central", principalId: null, customerGroup: "traditional_trade" as const, outletClass: null, customerChain: null, customerAccountId: null, priority: 100, effectiveFrom: T("2026-10-01"), effectiveTo: null, status: "active" as const, source: "manual" as const, notes: "Covers the Central traditional-trade gap" };
const noticeInput = { ruleId: "ntf-01", event: "submitted" as const, recipientPersonId: "ps-farah", recipientLabel: "Farah Mansour", channel: "in_app" as const, subject: "PRM-2026-0174 is waiting for your approval", body: "Submitted for level 1.", record: { flow: "promotions", id: "PRM-2026-0174" }, at: DEMO_DESIGN_NOW, status: "sent" as const };
const packInput = { principalId: "pr-orchardline", promotionIds: ["PRM-2026-0137"], cadence: "monthly" as const, periodStart: T("2026-07-01"), periodEnd: T("2026-08-31"), narrativeId: null };

const deductionInput = {
  documentNumber: "DN-PG-2400", channel: "manual" as const, partnerId: "rp-palmgate", principalId: "pr-halden", statementAmount: 4_000, format: "pdf_deduction_note" as const, language: "en" as const,
  documentName: "DN-PG-2400.pdf", uploadedBy: mariam, intakeConfidence: null, intakeSource: "manual" as const,
  lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DN-2400-1", periodStart: T("2026-08-01"), periodEnd: T("2026-08-31"), claimedQty: 1, claimedAmount: 4_000 }]
};
/** Souqline Summer Bulk at finance review: the overnight SQ-DN-3307 linked (adds its lines, D63), Send to posting (the round parks). */
async function toPosting0145(svc: TestServices): Promise<void> {
  await svc.claims.linkDeduction("SQ-DN-3307", { by: mariam, activityId: "PRM-2026-0145" });
  await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["send_to_posting"] });
}
async function toAcceptance0145(svc: TestServices): Promise<void> {
  await toPosting0145(svc);
  await svc.tradeActivities.approvePosting("PRM-2026-0145", { by: arjun });
  await svc.tradeActivities.completeErp("PRM-2026-0145", { by: arjun });
}
/** The M2 hand-off needs an analyst with a Kissflow user of her own (D30). */
const M2_WORLD = (w: World) => {
  for (const p of w.people) if (p.id === "ps-mariam") p.kissflowUserId = "UsMariamOwn";
};

const CASES: Record<string, Case> = {
  "envelopes.createRequest": async (svc, once, never) => {
    await once(() => svc.envelopes.createRequest(requestInput, arjun));
    await never(() => svc.envelopes.createRequest({ ...requestInput, amount: 0 }, arjun));
  },
  "envelopes.submitRequest": async (svc, once, never) => {
    await once(() => svc.envelopes.submitRequest("ER-2026-018", arjun));
    await never(() => svc.envelopes.submitRequest("ER-2026-017", arjun));
  },
  "envelopes.decideRequest": async (svc, once, never) => {
    await once(() => svc.envelopes.decideRequest("ER-2026-017", { decision: "approved", byPersonId: "ps-daniel" }));
    await never(() => svc.envelopes.decideRequest("ER-2026-018", { decision: "approved", byPersonId: "ps-daniel" }));
  },
  "promotions.createDraft": async (svc, once, never) => {
    await once(() => svc.promotions.createDraft(draftInput, rania));
    await never(() => svc.promotions.createDraft({ ...draftInput, brandId: "br-orchard-bars" }, rania));
  },
  "promotions.updateDraft": async (svc, once, never) => {
    await once(() => svc.promotions.updateDraft("PRM-2026-0172", { name: "Ramadan Suhoor Bars (v2)" }, rania));
    await never(() => svc.promotions.updateDraft("PRM-2026-0142", { name: "late change" }, rania));
  },
  // The legacy submit / funds / authority / send-back / reject / advance writes are gone (D62, fix-1): the trade
  // activity's own steps below cover them.
  // ── the trade activity on the Phase 2 graph (rebase T2.3)
  "tradeActivities.create": async (svc, once, never) => {
    await once(() => svc.tradeActivities.create({ ...draftInput, activity: { activityTypeId: "at-in-store", cofundingPct: 60, principalReference: "HAL-2027-0099", supportingDocumentRef: "plan.pdf" } }, rania));
    await never(() => svc.tradeActivities.create({ ...draftInput, activity: { cofundingPct: 140 } }, rania));
  },
  "tradeActivities.update": async (svc, once, never) => {
    await once(() => svc.tradeActivities.update("PRM-2027-0007", { objective: "Ramadan hydration baskets" }, { byPersonId: "ps-rania" }));
    await never(() => svc.tradeActivities.update("PRM-2026-0142", { objective: "late change" }, { byPersonId: "ps-rania" }));
  },
  "tradeActivities.submit": async (svc, once, never) => {
    await once(() => svc.tradeActivities.submit("PRM-2027-0007", { byPersonId: "ps-rania" }));
    await never(() => svc.tradeActivities.submit("PRM-2026-0142", { byPersonId: "ps-rania" }));
  },
  "tradeActivities.approve": async (svc, once, never) => {
    await once(() => svc.tradeActivities.approve("PRM-2026-0163", { byPersonId: "ps-arjun", note: "Within the envelope" }));
    await never(() => svc.tradeActivities.approve("PRM-2026-0157", { byPersonId: "ps-omar" }));
  },
  "tradeActivities.sendBack": async (svc, once, never) => {
    await once(() => svc.tradeActivities.sendBack("PRM-2026-0157", { byPersonId: "ps-grace", note: "Split the flyer weeks", to: "ACT.REQ" }));
    await never(() => svc.tradeActivities.sendBack("PRM-2026-0166", { byPersonId: "ps-khalid", note: " ", to: "ACT.REQ" }));
  },
  "tradeActivities.escalate": async (svc, once, never) => {
    await once(() => svc.tradeActivities.escalate("PRM-2026-0157", { by: { kind: "agent", agent: "deadline_shepherd" } }));
    await never(() => svc.tradeActivities.escalate("PRM-2026-0166", { by: { kind: "agent", agent: "deadline_shepherd" } }));
  },
  "tradeActivities.principalDecide": async (svc, once, never) => {
    await svc.tradeActivities.approve("PRM-2026-0166", { byPersonId: "ps-khalid" });
    const p = await svc.tradeActivities.get("PRM-2026-0166");
    const contact = svc.debugWorld().people.find((x) => x.role === "principal" && x.orgId === p?.principalId)?.id ?? "";
    await never(() => svc.tradeActivities.principalDecide("PRM-2026-0166", { byPersonId: contact, decision: "dispute", reason: " " }));
    await once(() => svc.tradeActivities.principalDecide("PRM-2026-0166", { byPersonId: contact, decision: "dispute", reason: "Split the bulk weeks" }));
  },
  "tradeActivities.confirm": async (svc, once, never) => {
    // regress-01 (D115): 0161's draft terms are sent at Approved first (a confirm with them still a draft is refused:
    // contract-suite, "takes the terms only at the steps Kissflow takes them").
    await svc.execution.sendTerms("TT-2026-0161", rania);
    await once(() => svc.tradeActivities.confirm("PRM-2026-0161", { byPersonId: "ps-rania" }));
    await never(() => svc.tradeActivities.confirm("PRM-2026-0142", { byPersonId: "ps-rania" }));
  },
  "tradeActivities.hold": async (svc, once, never) => {
    await once(() => svc.tradeActivities.hold("PRM-2026-0152", { byPersonId: "ps-faisal", reason: "Planogram reset in January" }));
    await never(() => svc.tradeActivities.hold("PRM-2026-0142", { byPersonId: "ps-rania", reason: "Too late" }));
  },
  "tradeActivities.resume": async (svc, once, never) => {
    await once(() => svc.tradeActivities.resume("PRM-2026-0158", { byPersonId: "ps-omar" }));
    await never(() => svc.tradeActivities.resume("PRM-2026-0142", { byPersonId: "ps-rania" }));
  },
  "tradeActivities.accept": async (svc, once, never) => {
    await once(() => svc.tradeActivities.accept("PRM-2026-0152", { byPersonId: "ps-faisal" }));
    await never(() => svc.tradeActivities.accept("PRM-2026-0161", { byPersonId: "ps-faisal" }));
  },
  "tradeActivities.confirmReady": async (svc, once, never) => {
    await once(() => svc.tradeActivities.confirmReady("PRM-2026-0153", { byPersonId: "ps-rania" }));
    await never(() => svc.tradeActivities.confirmReady("PRM-2026-0152", { byPersonId: "ps-rania" }));
  },
  "tradeActivities.withdraw": async (svc, once, never) => {
    await once(() => svc.tradeActivities.withdraw("PRM-2026-0170", { byPersonId: "ps-omar", note: "Replaced by the Eid plan" }));
    await never(() => svc.tradeActivities.withdraw("PRM-2026-0142", { byPersonId: "ps-rania", note: "Too late" }));
  },
  "tradeActivities.retire": async (svc, once, never) => {
    await once(() => svc.tradeActivities.retire("PRM-2026-0174", { byPersonId: "ps-rania" }));
    await never(() => svc.tradeActivities.retire("PRM-2026-0142", { byPersonId: "ps-leena" }));
  },
  "execution.generateTerms": async (svc, once, never) => {
    await approveThrough(svc, "PRM-2026-0163", { funds: "Within the envelope" });
    await once(() => svc.execution.generateTerms("PRM-2026-0163", rania));
    await never(() => svc.execution.generateTerms("PRM-2026-0163", rania));
  },
  "execution.sendTerms": async (svc, once, never) => {
    await once(() => svc.execution.sendTerms("TT-2026-0161", rania));
    await never(() => svc.execution.sendTerms("TT-2026-0152", rania));
  },
  "execution.acceptTerms": async (svc, once, never) => {
    await once(() => svc.execution.acceptTerms("TT-2026-0152", { byPersonId: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores" }));
    await never(() => svc.execution.acceptTerms("TT-2026-0142", { byPersonId: "ps-faisal", slotsCommitted: "again" }));
  },
  "execution.confirmReadiness": async (svc, once, never) => {
    await once(() => svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 900 }));
    await never(() => svc.execution.confirmReadiness("RD-2026-0153-marina", { byPersonId: "ps-faisal", confirmedQty: -1 }));
  },
  "execution.recordReceipt": async (svc, once, never) => {
    await once(() => svc.execution.recordReceipt("RD-2026-0149-al-barsha", { byPersonId: "ps-faisal", receivedQty: 1_200 }));
    await never(() => svc.execution.recordReceipt("RD-2026-0153-jvc", { byPersonId: "ps-faisal", receivedQty: 900 }));
  },
  "execution.scheduleVisit": async (svc, once, never) => {
    await once(() => svc.execution.scheduleVisit({ promotionId: "PRM-2026-0149", storeId: "st-pg-deira", merchandiserId: "ps-joel", scheduledFor: T("2026-09-26") }, rania));
    await never(() => svc.execution.scheduleVisit({ promotionId: "PRM-2026-0149", storeId: "st-pg-mirdif", merchandiserId: "ps-joel", scheduledFor: T("2026-09-26") }, rania));
  },
  "execution.logUpdate": async (svc, once, never) => {
    await once(() => svc.execution.logUpdate("VS-2026-0149-mirdif", { byPersonId: "ps-joel", text: "Price tag is wrong, store manager will fix by 4 pm", issue: { check: "price", owner: "store manager", dueAt: "2026-09-24T16:00:00+04:00" } }));
    await never(() => svc.execution.logUpdate("VS-2026-0149-mirdif", { byPersonId: "ps-joel", text: "  ", issue: null }));
  },
  "execution.nudgeVisit": async (svc, once, never) => {
    await once(() => svc.execution.nudgeVisit("VS-2026-0149-mirdif", { agent: "evidence_chaser", text: "Visit due today and no photo yet." }));
    await never(() => svc.execution.nudgeVisit("VS-2026-0142-al-barsha", { agent: "evidence_chaser", text: "Already visited." }));
  },
  "promotions.setHold": async (svc, once, never) => {
    await once(() => svc.promotions.setHold("PRM-2026-0172", { hold: true, reason: "Above the hold share.", by: { kind: "agent", agent: "budget_guardian" } }));
    await never(() => svc.promotions.setHold("PRM-2026-0142", { hold: true, reason: "Approved plans are locked.", by: { kind: "agent", agent: "budget_guardian" } }));
  },
  "execution.recordVisit": async (svc, once, never) => {
    await once(() => svc.execution.recordVisit("VS-2026-0149-mirdif", { byPersonId: "ps-joel", checklist: [{ label: "Display built", done: true }] }));
    await never(() => svc.execution.recordVisit("VS-2026-0142-al-barsha", { byPersonId: "ps-joel", checklist: [] }));
  },
  "execution.addEvidence": async (svc, once, never) => {
    await once(() => svc.execution.addEvidence(evidenceInput, { kind: "human", personId: "ps-joel" }));
    await never(() => svc.execution.addEvidence({ ...evidenceInput, promotionId: "PRM-2026-9999" }, { kind: "human", personId: "ps-joel" }));
  },
  "execution.overrideVerdict": async (svc, once, never) => {
    await once(() => svc.execution.overrideVerdict("EV-2026-0149-deira", { byPersonId: "ps-rania", check: "price", state: "pass", note: "Tag replaced" }));
    await never(() => svc.execution.overrideVerdict("EV-2026-0149-deira", { byPersonId: "ps-rania", check: "display", state: "pass", note: "Again" }));
  },
  "claims.ingestDocument": async (svc, once, never) => {
    await once(() => svc.claims.ingestDocument(ingestInput("DF-CLM-0630"), { kind: "agent", agent: "claim_intake" }));
    await never(() => svc.claims.ingestDocument(ingestInput("DN-PG-2291"), { kind: "agent", agent: "claim_intake" }));
  },
  "claims.recordMatch": async (svc, once, never) => {
    await once(() => svc.claims.recordMatch(matchInput("DN-PG-2291-L4"), { kind: "agent", agent: "exception_worker" }));
    await never(() => svc.claims.recordMatch(matchInput("DN-PG-2291-L9"), { kind: "agent", agent: "exception_worker" }));
  },
  "claims.decideLine": async (svc, once, never) => {
    await once(() => svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 1_000, by: mariam }));
    await never(() => svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 167_001, by: mariam }));
  },
  "disputes.move": async (svc, once, never) => {
    await once(() => svc.disputes.move("DSP-2026-030", "with_retailer", mariam));
    await never(() => svc.disputes.move("DSP-2026-030", "with_retailer", mariam));
  },
  "disputes.respond": async (svc, once, never) => {
    await once(() => svc.disputes.respond("DSP-2026-027", { by: faisal, body: "Two sessions were rained off" }));
    await never(() => svc.disputes.respond("DSP-2026-027", { by: faisal, body: "  " }));
  },
  "disputes.attachLetter": async (svc, once, never) => {
    await once(() => svc.disputes.attachLetter("DSP-2026-030", "AI-MX-DN-PG-2291-L5", mariam));
    await never(() => svc.disputes.attachLetter("DSP-2026-030", "AI-NOPE", mariam));
  },
  "disputes.resolve": async (svc, once, never) => {
    await once(() => svc.disputes.resolve("DSP-2026-030", { byPersonId: "ps-mariam", recovered: 6_000, accepted: 0, writtenOff: 0 }));
    await never(() => svc.disputes.resolve("DSP-2026-027", { byPersonId: "ps-mariam", recovered: 1_000, accepted: 0, writtenOff: 0 }));
  },
  "settlements.approve": async (svc, once, never) => {
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 100_000, by: mariam });
    await once(() => svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 60_000 }], by: mariam }));
    await never(() => svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 20_000 }, { lineId: "DN-PG-2291-L4", amount: 20_000 }], by: mariam }));
  },
  // The legacy ERP path takes a settlement without a posting set; a set reversed before posting is never posted (D67).
  "settlements.markPosted": async (svc, once, never) => {
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 100_000, by: mariam });
    const { settlement } = await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 60_000 }], by: mariam });
    await once(() => svc.settlements.markPosted(settlement.id, mariam));
    await never(() => svc.settlements.markPosted("STL-2026-0319", mariam));
  },
  "settlements.reverse": async (svc, once, never) => {
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 100_000, by: mariam });
    const { settlement } = await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 60_000 }], by: mariam });
    await once(() => svc.settlements.reverse(settlement.id, mariam));
    await never(() => svc.settlements.reverse("STL-2026-0320", mariam));
  },
  "claimPacks.draft": async (svc, once, never) => {
    await once(() => svc.claimPacks.draft(packInput, { kind: "agent", agent: "principal_reporter" }));
    await never(() => svc.claimPacks.draft({ ...packInput, principalId: "pr-halden" }, mariam));
  },
  "claimPacks.submit": async (svc, once, never) => {
    await once(() => svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 }));
    await never(() => svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 }));
  },
  "claimPacks.confirm": async (svc, once, never) => {
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    await once(() => svc.claimPacks.confirm("CP-2026-014", { byPersonId: "ps-daniel" }));
    await never(() => svc.claimPacks.confirm("CP-2026-014", { byPersonId: "ps-daniel" }));
  },
  "claimPacks.dispute": async (svc, once, never) => {
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    await never(() => svc.claimPacks.dispute("CP-2026-014", { byPersonId: "ps-daniel", amount: 400_000, reason: "over_claim", body: "Too much", slaDays: 10 }));
    await once(() => svc.claimPacks.dispute("CP-2026-014", { byPersonId: "ps-daniel", amount: 36_000, reason: "missing_evidence", body: "Three stores lack photos", slaDays: 10 }));
  },
  "claimPacks.recordPayment": async (svc, once, never) => {
    await once(() => svc.claimPacks.recordPayment("CP-2026-012", { byPersonId: "ps-mariam", amount: 227_700, reference: "OL-PAY-1", proofDocumentName: "OL-PAY-1.pdf" }));
    await never(() => svc.claimPacks.recordPayment("CP-2026-014", { byPersonId: "ps-mariam", amount: 1, reference: "x", proofDocumentName: "x.pdf" }));
  },
  "learning.saveAiOutput": async (svc, once, never) => {
    await once(() => svc.learning.saveAiOutput(aiInput("PRM-2027-0007"), { kind: "agent", agent: "next_cycle_planner" }));
    await never(() => svc.learning.saveAiOutput(aiInput("PRM-2027-9999"), { kind: "agent", agent: "next_cycle_planner" }));
  },
  "learning.finaliseScorecard": async (svc, once, never) => {
    await once(() => svc.learning.finaliseScorecard("SC-PRM-2026-0137", { byPersonId: "ps-rania" }));
    await never(() => svc.learning.finaliseScorecard("SC-PRM-2026-0131", { byPersonId: "ps-rania" }));
  },
  "agents.updatePolicy": async (svc, once, never) => {
    await once(() => svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { valueLimit: 100_000 } }));
    await never(() => svc.agents.updatePolicy("ap-nope", { byPersonId: "ps-leena", enabled: false }));
  },
  "agents.logRun": async (svc, once, never) => {
    await once(() => svc.agents.logRun(runInput("evidence_chaser:t-1")));
    await never(() => svc.agents.logRun(runInput("evidence_chaser:t-2", "2026-09-24")));
  },
  "agents.undo": async (svc, once, never) => {
    await once(() => svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" }));
    await never(() => svc.agents.undo("AR-BG-PRM-2027-0007", { byPersonId: "ps-arjun" }));
  },
  "config.save": async (svc, once, never) => {
    await once(() => svc.config.save("approverDirectory", dirInput, { byPersonId: "ps-leena" }));
    await never(() => svc.config.save("approverDirectory", { ...dirInput, key: "DIR-91", position: "regional_boss" as never }, { byPersonId: "ps-leena" }));
  },
  "config.retire": async (svc, once, never) => {
    await once(() => svc.config.retire("approverDirectory", "dir-13", { byPersonId: "ps-leena", note: "Left the company" }));
    await never(() => svc.config.retire("approverDirectory", "dir-13", { byPersonId: "ps-leena", note: "Again" }));
  },
  "config.restore": async (svc, once, never) => {
    await once(() => svc.config.restore("activityTypes", "at-loyalty", { byPersonId: "ps-leena" }));
    await never(() => svc.config.restore("activityTypes", "at-sell-in", { byPersonId: "ps-leena" }));
  },
  "config.setPolicy": async (svc, once, never) => {
    await once(() => svc.config.setPolicy("routing.preset", "lean", { byPersonId: "ps-leena" }));
    await never(() => svc.config.setPolicy("bulk.allowStepJump", true, { byPersonId: "ps-leena" }));
  },
  "config.logNotifications": async (svc, once, never) => {
    await once(() => svc.config.logNotifications([noticeInput], { kind: "agent", agent: "deadline_shepherd" }));
    await never(() => svc.config.logNotifications([{ ...noticeInput, event: "sent_to_moon" as never }], { kind: "agent", agent: "deadline_shepherd" }));
  },
  "masters.update": async (svc, once, never) => {
    await once(() => svc.masters.update("retailPartners", "rp-souqline", { salesUnitId: "su-central", customerGroup: "food_service" }, { byPersonId: "ps-leena", note: "Moved to the Central food-service desk" }));
    await never(() => svc.masters.update("principals", "pr-halden", { name: "Renamed" } as never, { byPersonId: "ps-leena" }));
  },
  // ── Phase 3 (rebase T3.3) ──
  "tradeActivities.submitProof": async (svc, once, never) => {
    await never(() => svc.tradeActivities.submitProof("PRM-2026-0149", { byPersonId: "ps-mariam", lines: [{ lineId: "PRM-2026-0149-L3", claimAmountGross: 10_500 }] }));
    await once(() => svc.tradeActivities.submitProof("PRM-2026-0149", { byPersonId: "ps-rania", lines: [{ lineId: "PRM-2026-0149-L3", claimAmountGross: 10_500, customerInvoiceNo: "PG-INV-9001", proofRef: "PG-BARSHA.jpg" }] }));
  },
  "tradeActivities.markProofOverdue": async (svc, once, never) => {
    await never(() => svc.tradeActivities.markProofOverdue("PRM-2026-0149", { by: { kind: "agent", agent: "deadline_shepherd" } }));
    await once(() => svc.tradeActivities.markProofOverdue("PRM-2026-0142", { by: { kind: "agent", agent: "deadline_shepherd" } }));
  },
  "tradeActivities.financeDecide": async (svc, once, never) => {
    await never(() => svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction"] }));
    await once(() => svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction"], comments: "The sales unit is wrong" }));
  },
  "tradeActivities.reworkProof": async (svc, once, never) => {
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["insufficient_proof"], comments: "Attach the bulk invoice" });
    await never(() => svc.tradeActivities.reworkProof("PRM-2026-0145", { byPersonId: "ps-mariam" }));
    await once(() => svc.tradeActivities.reworkProof("PRM-2026-0145", { byPersonId: "ps-omar", note: "Invoice attached" }));
  },
  "tradeActivities.reworkMasterData": async (svc, once, never) => {
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction"], comments: "The sales unit is wrong" });
    await never(() => svc.tradeActivities.reworkMasterData("PRM-2026-0145", { byPersonId: "ps-faisal" }));
    await once(() => svc.tradeActivities.reworkMasterData("PRM-2026-0145", { byPersonId: "ps-omar", note: "Checked" }));
  },
  "tradeActivities.financeReturn": async (svc, once, never) => {
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["cofunding_change"], comments: "Halden agreed 50%" });
    await never(() => svc.tradeActivities.financeReturn("PRM-2026-0145", { byPersonId: "ps-omar", cofundingPct: 150 }));
    await once(() => svc.tradeActivities.financeReturn("PRM-2026-0145", { byPersonId: "ps-omar", cofundingPct: 50 }));
  },
  "tradeActivities.reapprove": async (svc, once, never) => {
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["cofunding_change"], comments: "Halden agreed 50%" });
    await svc.tradeActivities.financeReturn("PRM-2026-0145", { byPersonId: "ps-omar", cofundingPct: 50 });
    await never(() => svc.tradeActivities.reapprove("PRM-2026-0145", { byPersonId: "ps-tariq" }));
    await once(() => svc.tradeActivities.reapprove("PRM-2026-0145", { byPersonId: "ps-khalid" }));
  },
  "tradeActivities.parkPosting": async (svc, once, never) => {
    await toPosting0145(svc);
    await never(() => svc.tradeActivities.parkPosting("PRM-2026-0142", { by: arjun }));
    await once(() => svc.tradeActivities.parkPosting("PRM-2026-0145", { by: arjun }));
  },
  "tradeActivities.approvePosting": async (svc, once, never) => {
    await toPosting0145(svc);
    await never(() => svc.tradeActivities.approvePosting("PRM-2026-0145", { by: { kind: "agent", agent: "straight_through_settler" } }));
    await once(() => svc.tradeActivities.approvePosting("PRM-2026-0145", { by: arjun }));
  },
  "tradeActivities.completeErp": async (svc, once, never) => {
    await toPosting0145(svc);
    await svc.tradeActivities.approvePosting("PRM-2026-0145", { by: arjun });
    await never(() => svc.tradeActivities.completeErp("PRM-2026-0142", { by: arjun }));
    await once(() => svc.tradeActivities.completeErp("PRM-2026-0145", { by: arjun }));
  },
  "tradeActivities.principalAccept": async (svc, once, never) => {
    await toAcceptance0145(svc);
    await never(() => svc.tradeActivities.principalAccept("PRM-2026-0145", { byPersonId: "ps-claire" }));
    await once(() => svc.tradeActivities.principalAccept("PRM-2026-0145", { byPersonId: "ps-daniel" }));
  },
  "tradeActivities.principalDispute": async (svc, once, never) => {
    await toAcceptance0145(svc);
    await never(() => svc.tradeActivities.principalDispute("PRM-2026-0145", { byPersonId: "ps-daniel", reason: "duplicate", note: " " }));
    await once(() => svc.tradeActivities.principalDispute("PRM-2026-0145", { byPersonId: "ps-daniel", reason: "duplicate", note: "Line 2 repeats an earlier claim" }));
  },
  "tradeActivities.disputeRespond": async (svc, once, never) => {
    await toAcceptance0145(svc);
    await svc.tradeActivities.principalDispute("PRM-2026-0145", { byPersonId: "ps-daniel", reason: "duplicate", note: "Line 2 repeats an earlier claim" });
    await never(() => svc.tradeActivities.disputeRespond("PRM-2026-0145", { byPersonId: "ps-arjun", response: " " }));
    await once(() => svc.tradeActivities.disputeRespond("PRM-2026-0145", { byPersonId: "ps-arjun", response: "Dispute settled: a different invoice" }));
  },
  "tradeActivities.closeReview": async (svc, once, never) => {
    const owner = svc.debugWorld().promotions.find((p) => p.id === "PRM-2026-0137")?.ownerId ?? "";
    await never(() => svc.tradeActivities.closeReview("PRM-2026-0137", { byPersonId: "ps-mariam" }));
    await once(() => svc.tradeActivities.closeReview("PRM-2026-0137", { byPersonId: owner }));
  },
  "claims.intakeDeduction": async (svc, once, never) => {
    await never(() => svc.claims.intakeDeduction({ ...deductionInput, partnerId: null }, mariam));
    await once(() => svc.claims.intakeDeduction(deductionInput, mariam));
  },
  "claims.matchDeduction": async (svc, once, never) => {
    await svc.claims.intakeDeduction(deductionInput, mariam);
    await never(() => svc.claims.matchDeduction("DN-PG-2400", { by: mariam, lines: [{ lineId: "DN-PG-2400-L9", status: "unmatched", reason: "x" }] }));
    await once(() => svc.claims.matchDeduction("DN-PG-2400", { by: mariam, lines: [{ lineId: "DN-PG-2400-L1", status: "unmatched", reason: "No activity of this account has a sampling line" }] }));
  },
  "claims.closeDeduction": async (svc, once, never) => {
    // D91: the matched lines link to Summer Chill first; a closed deduction cannot link any more (the Phase 4 write-off
    // refusal is in the Phase 3 contract).
    await never(() => svc.claims.closeDeduction("DN-PG-2291", { byPersonId: "ps-mariam", outcome: "dispute", note: "L5 repeats DN-PG-2244-L1" }));
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
    await once(() => svc.claims.closeDeduction("DN-PG-2291", { byPersonId: "ps-mariam", outcome: "dispute", note: "L5 repeats DN-PG-2244-L1" }));
  },
  "claims.linkDeduction": async (svc, once, never) => {
    await never(() => svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0131" }));
    await once(() => svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" }));
  },
  "claims.applyLink": async (svc, once, never) => {
    await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
    await never(() => svc.claims.applyLink("DF-CLM-0613", { byPersonId: "ps-mariam" }));
    await once(() => svc.claims.applyLink("DF-CLM-0613", { byPersonId: "ps-omar" }));
  },
  // ── Phase 4 (T4.2): change requests, the claim loop, the close outcomes ──
  "tradeActivities.raiseChange": async (svc, once, never) => {
    // Back to School Hair Care is in market: only the level-2 person (Khalid, from the directory) may cancel; Rania holds the step (M2).
    await never(() => svc.tradeActivities.raiseChange({ changeType: "cancel", activityId: "PRM-2026-0149", byPersonId: "ps-rania", reason: "Store refit" }));
    await once(() => svc.tradeActivities.raiseChange({ changeType: "cancel", activityId: "PRM-2026-0149", byPersonId: "ps-khalid", reason: "Store refit" }));
  },
  "tradeActivities.submitChange": async (svc, once, never) => {
    await never(() => svc.tradeActivities.submitChange("CHG-2026-0004", { byPersonId: "ps-omar" }));
    await once(() => svc.tradeActivities.submitChange("CHG-2026-0004", { byPersonId: "ps-rania" }));
  },
  "tradeActivities.applyChange": async (svc, once, never) => {
    await never(() => svc.tradeActivities.applyChange("CHG-2026-0001", { byPersonId: "ps-mariam" }));
    await once(() => svc.tradeActivities.applyChange("CHG-2026-0001", { byPersonId: "ps-omar" }));
  },
  "tradeActivities.cancelDecide": async (svc, once, never) => {
    await svc.tradeActivities.applyChange("CHG-2026-0001", { byPersonId: "ps-omar" });
    await never(() => svc.tradeActivities.cancelDecide("PRM-2026-0158", { byPersonId: "ps-tariq", decision: "approve" }));
    await once(() => svc.tradeActivities.cancelDecide("PRM-2026-0158", { byPersonId: "ps-salma", decision: "approve" }));
  },
  "claims.routeToClaim": async (svc, once, never) => {
    await svc.claims.intakeDeduction(retroInput, mariam);
    await svc.claims.matchDeduction("DF-CLM-0701", { by: mariam, lines: [{ lineId: "DF-CLM-0701-L1", status: "unmatched", reason: "No activity of Dunefresh covers this tasting" }] });
    await never(() => svc.claims.routeToClaim("DF-CLM-0701", { byPersonId: "ps-omar" }));
    await once(() => svc.claims.routeToClaim("DF-CLM-0701", { byPersonId: "ps-mariam" }));
  },
  "claims.claimDeduction": async (svc, once, never) => {
    const claim = { kind: "retroactive" as const, amount: 9_800, description: "Weekend tasting stand, Halden Spring", principalId: "pr-halden", brandId: "br-halden-spring", activityTypeId: "at-in-store", cofundingPct: 60 };
    await never(() => svc.claims.claimDeduction("DF-CLM-0607", { byPersonId: "ps-omar", claim }));
    await once(() => svc.claims.claimDeduction("DF-CLM-0607", { byPersonId: "ps-meera", claim }));
  },
  "claims.decideWriteOff": async (svc, once, never) => {
    await svc.claims.closeDeduction("SQ-DN-3296", { byPersonId: "ps-mariam", outcome: "write_off", note: "Pallet rental below the dispute threshold" });
    await never(() => svc.claims.decideWriteOff("SQ-DN-3296", { byPersonId: "ps-mariam", note: "Agreed" }));
    await once(() => svc.claims.decideWriteOff("SQ-DN-3296", { byPersonId: "ps-arjun", note: "Agreed: below the dispute threshold" }));
  },
  // ── Phase 5: agreements and rebates ──
  "agreements.create": async (svc, once, never) => {
    await never(() => svc.agreements.create({ ...agreementInput, terms: [{ ...agreementInput.terms[0]!, ratePct: 120 }] }));
    await once(() => svc.agreements.create(agreementInput));
  },
  "agreements.submit": async (svc, once, never) => {
    const a = await svc.agreements.create(agreementInput);
    await never(() => svc.agreements.submit(a.id, { byPersonId: "ps-nadia" }));
    await once(() => svc.agreements.submit(a.id, { byPersonId: "ps-arjun" }));
  },
  "agreements.approve": async (svc, once, never) => {
    await never(() => svc.agreements.approve(DUN, { byPersonId: "ps-nadia" }));
    await once(() => svc.agreements.approve(DUN, { byPersonId: "ps-tariq" }));
  },
  "agreements.sendBack": async (svc, once, never) => {
    await never(() => svc.agreements.sendBack(DUN, { byPersonId: "ps-tariq", note: "" }));
    await once(() => svc.agreements.sendBack(DUN, { byPersonId: "ps-tariq", note: "Split the listing fee by store." }));
  },
  "agreements.principalDecide": async (svc, once, never) => {
    await svc.agreements.approve(DUN, { byPersonId: "ps-tariq" });
    await never(() => svc.agreements.principalDecide(DUN, { byPersonId: "ps-claire", decision: "approve" }));
    await once(() => svc.agreements.principalDecide(DUN, { byPersonId: "ps-daniel", decision: "approve" }));
  },
  "agreements.terminate": async (svc, once, never) => {
    await never(() => svc.agreements.terminate("AGR-HAL-PAL-001", { byPersonId: "ps-arjun", date: T("2026-11-30"), reason: "" }));
    await once(() => svc.agreements.terminate("AGR-HAL-PAL-001", { byPersonId: "ps-arjun", date: T("2026-11-30"), reason: "Range moved to another supplier" }));
  },
  "agreements.runAccruer": async (svc, once, never) => {
    await svc.agreements.approve(DUN, { byPersonId: "ps-tariq" });
    await svc.agreements.principalDecide(DUN, { byPersonId: "ps-daniel", decision: "approve" });
    await never(() => svc.agreements.runAccruer({ byPersonId: "ps-nobody", trigger: "run_now" }));
    await once(() => svc.agreements.runAccruer({ byPersonId: "ps-arjun", trigger: "run_now" }));
  },
  "agreements.reviewSettlement": async (svc, once, never) => {
    await never(() => svc.agreements.reviewSettlement("REB-2026-0003", { byPersonId: "ps-arjun" }));
    await once(() => svc.agreements.reviewSettlement("REB-2026-0003", { byPersonId: "ps-mariam", comments: "Band 3" }));
  },
  "agreements.decideSettlement": async (svc, once, never) => {
    await never(() => svc.agreements.decideSettlement("REB-2026-0002", { byPersonId: "ps-mariam", decision: "approve" }));
    await once(() => svc.agreements.decideSettlement("REB-2026-0002", { byPersonId: "ps-arjun", decision: "approve" }));
  },
  "agreements.completeSettlement": async (svc, once, never) => {
    await svc.agreements.decideSettlement("REB-2026-0002", { byPersonId: "ps-arjun", decision: "approve" });
    await never(() => svc.agreements.completeSettlement("REB-2026-0002", { byPersonId: "ps-mariam" }));
    await once(() => svc.agreements.completeSettlement("REB-2026-0002", { byPersonId: "ps-arjun" }));
  },
  "activity.append": async (svc, once, never) => {
    await once(() => svc.activity.append({ actor: rania, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-0142" }, summary: "Called Faisal", note: null }));
    await never(() => svc.activity.append({ actor: rania, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-9999" }, summary: "Nowhere", note: null }));
  }
};

/** Every write method, read off the shared write factories themselves, as "api.method". */
export function writeNames(): string[] {
  const s = createDemoStore({ storage: memoryStore(), offsetMs: 0, now: () => Date.parse(DEMO_DESIGN_NOW) });
  const groups: Array<[string, object]> = [
    ["envelopes", envelopeWrites(s)], ["promotions", promotionWrites(s)], ["tradeActivities", tradeActivityWrites(s)], ["execution", executionWrites(s)], ["claims", { ...claimWrites(s), ...deductionWrites(s) }], ["disputes", disputeWrites(s)],
    ["settlements", settlementWrites(s)], ["claimPacks", claimPackWrites(s)], ["learning", learningWrites(s)], ["agents", agentWrites(s)], ["activity", activityWrites(s)],
    ["config", configWrites(s)], ["masters", mastersWrites(s)], ["agreements", agreementWrites(s)]
  ];
  return groups.flatMap(([api, writes]) => Object.keys(writes).map((m) => `${api}.${m}`)).sort();
}

export function activityContract(f: ServicesFactory): void {
  describe(`activity log, write by write (BR14), ${f.name} services`, () => {
    it("covers every write", () => {
      expect(Object.keys(CASES).sort()).toEqual(writeNames());
      expect(writeNames()).toHaveLength(94);
    });
    for (const [name, run] of Object.entries(CASES)) {
      it(`${name}: one entry on success, none on refusal`, async () => {
        const svc = name === "claims.applyLink" ? f.makeWith(M2_WORLD) : f.make();
        const calls = { once: 0, never: 0 };
        const stored = () => f.storedActivityCount?.(svc) ?? 0;
        const once: Step = async (call) => {
          calls.once += 1;
          const before = svc.debugWorld().activity.length, kf = stored();
          await call();
          expect(svc.debugWorld().activity.length - before).toBe(1);
          if (f.storedActivityCount !== undefined) expect(stored() - kf, `${f.name}: PG Activity Log rows`).toBe(1);
        };
        const never: Step = async (call) => {
          calls.never += 1;
          const before = svc.debugWorld(), kf = stored();
          await expect(call()).rejects.toBeInstanceOf(ServiceError);
          expect(svc.debugWorld()).toEqual(before);
          expect(stored()).toBe(kf);
        };
        await run(svc, once, never);
        expect(calls).toEqual({ once: 1, never: 1 });
      });
    }
  });
}
