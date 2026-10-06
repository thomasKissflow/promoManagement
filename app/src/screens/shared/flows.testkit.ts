// Test-only (imported by *.logic.test.ts, never by a screen): the Act 2–4 steps on the demo services, so the Phase 3
// screen view models are tested on the world the story leaves (real seed values; the services are the T3.3 ones).
import type { Actor, TradeActivity } from "@/domain/types";
import { demoFactory, type TestServices } from "@/services/factories";

export const SC = "PRM-2026-0142";
export const DN = "DN-PG-2291";
export const mariam: Actor = { kind: "human", personId: "ps-mariam" };
export const arjun: Actor = { kind: "human", personId: "ps-arjun" };

export const freshServices = (): TestServices => demoFactory().make();

/** Act 2: L4 132,000 accepted + 36,000 disputed (three stores), L5 the 22,800 duplicate disputed, the link (M1). */
export async function act2(svc: TestServices): Promise<void> {
  await svc.claims.decideLine({ lineId: `${DN}-L4`, action: "accept", amount: 132_000, by: mariam });
  await svc.claims.decideLine({ lineId: `${DN}-L4`, action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } });
  await svc.claims.decideLine({ lineId: `${DN}-L5`, action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
  await svc.claims.linkDeduction(DN, { by: mariam, activityId: SC });
}

/** Act 3's retail reply (story-act3.spec.ts): Faisal answers DSP-2026-031 with Motor City's photo, so the 24,000 recovered concedes Silicon Oasis and Al Qusais. */
export async function faisalRepliesWithPhoto(svc: TestServices): Promise<void> {
  const faisal: Actor = { kind: "human", personId: "ps-faisal" };
  const ev = await svc.execution.addEvidence({
    visitId: null, promotionId: SC, storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-08-12T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown",
    photo: { kind: "illustration", seed: "motor-city-gondola.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null
  }, faisal);
  await svc.disputes.respond("DSP-2026-031", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
}

/** Act 2's decision and Act 3 up to posting approval: Insufficient proof + Send to posting, Faisal's photo, the disputes resolve, the proof arm closes. */
export async function toPostingApproval(svc: TestServices): Promise<TradeActivity> {
  await act2(svc);
  await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet; the rest is cleared." });
  await faisalRepliesWithPhoto(svc);
  await svc.disputes.resolve("DSP-2026-031", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
  await svc.disputes.resolve("DSP-2026-032", { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
  return svc.tradeActivities.reworkProof(SC, { byPersonId: "ps-rania", note: "Motor City photo attached" });
}

/** Act 3–4: posting approval, ERP on the next catch-up, Summer Chill at principal acceptance. */
export async function toPrincipalAcceptance(svc: TestServices): Promise<void> {
  await toPostingApproval(svc);
  await svc.tradeActivities.approvePosting(SC, { by: arjun });
  await svc.tradeActivities.completeErp(SC, { by: { kind: "agent", agent: "straight_through_settler" } });
}

/** 0144 with both overnight deductions linked (30,600 + 34,500), at finance review. */
export async function link0144(svc: TestServices): Promise<void> {
  await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
  await svc.claims.linkDeduction("DF-CLM-0614", { by: mariam, activityId: "PRM-2026-0144" });
}
