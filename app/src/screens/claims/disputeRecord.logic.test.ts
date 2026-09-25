import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { disputeView } from "../shared/disputeView.logic";
import { draftDispute, sendDispute } from "./dispute.logic";
import { photosAwaitingCheck, resolveProposal } from "./disputeRecord.logic";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const faisal = { kind: "human" as const, personId: "ps-faisal" };

async function afterAct2() {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  const draft = draftDispute(svc.debugWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, { name: "Mariam Saleh", title: "Trade Finance Analyst" });
  if (draft === null) throw new Error("nothing to dispute");
  await sendDispute(svc, draft, draft.items, draft.letter, mariam);
  return svc;
}

describe("the analyst's dispute record", () => {
  it("proposes recovering the whole duplicate and every store still without a photo", async () => {
    const svc = await afterAct2();
    const dup = disputeView(svc.debugWorld(), "DSP-2026-032", DEMO_DESIGN_NOW);
    const gate = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(dup?.duplicateOf).toMatchObject({ lineId: "DN-PG-2244-L1", claimId: "DN-PG-2244", settlementId: "STL-2026-0306" });
    expect(dup && resolveProposal(dup)).toMatchObject({ recovered: 22_800, accepted: 0 });
    expect(gate?.letter?.startsWith("Dear Faisal Qureshi,")).toBe(true);
    expect(gate && resolveProposal(gate)).toMatchObject({ recovered: 36_000, accepted: 0 });
  });
  it("after Act 3's photo for Motor City is confirmed, proposes 24,000 recovered and 12,000 accepted", async () => {
    const svc = await afterAct2();
    const store = svc.debugWorld().stores.find((s) => s.id === "st-pg-motor-city");
    const ev = await svc.execution.addEvidence({ visitId: null, promotionId: "PRM-2026-0142", storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-07-06T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown", photo: { kind: "illustration", seed: "motor-city.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null }, faisal);
    await svc.disputes.respond("DSP-2026-031", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
    let v = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(v && photosAwaitingCheck(v).map((t) => [t.storeName, t.inWindow])).toEqual([[store?.name, true]]);
    await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-mariam", check: "display", state: "pass", note: "Display visible on the partner's photo" });
    v = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(v && photosAwaitingCheck(v)).toEqual([]);
    expect(v && resolveProposal(v)).toMatchObject({ recovered: 24_000, accepted: 12_000, writtenOff: 0 });
  });
  it("leaves claim-pack disputes to the claim pack", async () => {
    const svc = await afterAct2();
    const pack = disputeView(svc.debugWorld(), "DSP-2026-029", DEMO_DESIGN_NOW);
    expect(pack?.pack?.id).toBe("CP-2026-013");
    expect(pack && resolveProposal(pack)).toBeNull();
  });
  it("never offers a photo for a second check: the services keep one override per photo", async () => {
    const svc = await afterAct2();
    const ev = await svc.execution.addEvidence({ visitId: null, promotionId: "PRM-2026-0142", storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-07-06T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown", photo: { kind: "illustration", seed: "motor-city.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null }, faisal);
    await svc.disputes.respond("DSP-2026-031", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
    await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-mariam", check: "display", state: "warn", note: "Too dark to tell" });
    const v = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(v && photosAwaitingCheck(v)).toEqual([]);
    await expect(svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-mariam", check: "display", state: "pass", note: "Second look" })).rejects.toThrow("This photo already has an override.");
    expect(v && resolveProposal(v)).toMatchObject({ recovered: 36_000, accepted: 0 });
  });
});
