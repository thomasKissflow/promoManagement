import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { draftDispute, sendDispute } from "../claims/dispute.logic";
import { resolveProposal } from "../claims/disputeRecord.logic";
import { disputeView } from "../shared/disputeView.logic";
import { middayOn, replyReady, replySummary, sendReply, type Reply } from "./response.logic";
import { partnerDisputes, retailDeskView } from "./retail.logic";
import { approveThrough } from "@/services/approvals.testkit";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const faisal = { kind: "human" as const, personId: "ps-faisal" };

async function afterAct2() {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  const draft = draftDispute(svc.debugWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, { name: "Mariam Saleh", title: "Trade Finance Analyst" });
  if (draft === null) throw new Error("nothing to dispute");
  await sendDispute(svc, draft, draft.items, draft.letter, mariam);
  return svc;
}
const view = (svc: Awaited<ReturnType<typeof afterAct2>>, id: string) => {
  const v = disputeView(svc.debugWorld(), id, DEMO_DESIGN_NOW);
  if (v === null) throw new Error(id);
  return v;
};

describe("the partner desk", () => {
  it("puts Act 2's two disputes at the top of Faisal's desk, awaiting his reply, and only Palmgate's records", async () => {
    const svc = await afterAct2();
    const desk = retailDeskView(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate");
    expect(desk.awaiting.map((d) => [d.dispute.id, d.dispute.amount])).toEqual([["DSP-2026-027", 2_200], ["DSP-2026-031", 36_000], ["DSP-2026-032", 22_800]]);
    expect(desk.disputes.every((d) => d.dispute.partnerId === "rp-palmgate")).toBe(true);
    expect(desk.claims.every((c) => c.claim.partnerId === "rp-palmgate")).toBe(true);
    expect(desk.readiness.map((r) => [r.promotionName, r.stores])).toEqual([["Autumn Crisps Display", 5]]);
    expect(desk.termsToAccept.map((t) => t.promotionName)).toEqual(["National Day Hydration"]);
  });
  it("never shows a dispute the distributor has not sent", async () => {
    const svc = await afterAct2();
    expect(partnerDisputes(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate").some((d) => d.dispute.status === "raised")).toBe(false);
    expect(partnerDisputes(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-souqline").map((d) => d.dispute.id)).toEqual([]);
  });
});

describe("the dispute reply", () => {
  it("concedes two stores, sends a photo for Motor City and the duplicate, as Act 3 tells it", async () => {
    const svc = await afterAct2();
    const gate = view(svc, "DSP-2026-031");
    const reply: Reply = {
      kind: "stores",
      decisions: [
        { storeId: "st-pg-silicon-oasis", action: "concede" },
        { storeId: "st-pg-motor-city", action: "counter", fileName: "motor-city-gondola.jpg", takenOn: "2026-07-06" },
        { storeId: "st-pg-al-qusais", action: "concede" }
      ]
    };
    expect(replyReady(gate, reply)).toBe(true);
    expect(replySummary(gate, reply)).toBe("We accept the deduction for Palmgate Silicon Oasis and Palmgate Al Qusais (AED 24,000). We attached a photo from our staff for Palmgate Motor City.");
    await sendReply(svc, gate, reply, faisal);
    await sendReply(svc, view(svc, "DSP-2026-032"), { kind: "concede" }, faisal);
    const after = view(svc, "DSP-2026-031");
    expect(after.dispute.status).toBe("responded");
    expect(after.stores.find((s) => s.storeId === "st-pg-motor-city")?.counterPhoto).toMatchObject({ capturedBy: { kind: "retailer" }, geofence: "unknown", source: "rules" });
    expect(view(svc, "DSP-2026-032").thread.at(-1)?.body).toBe("We accept: this line repeats PG-PO-7731, already deducted on DN-PG-2244.");
    // Until a person confirms the display on the photo, the evidence still supports recovering all 36,000.
    expect(resolveProposal(after)).toMatchObject({ recovered: 36_000, accepted: 0 });
  });
  it("is not ready until every store has a decision and every photo a file and a date", async () => {
    const svc = await afterAct2();
    const gate = view(svc, "DSP-2026-031");
    expect(replyReady(gate, { kind: "stores", decisions: [{ storeId: "st-pg-silicon-oasis", action: "concede" }] })).toBe(false);
    expect(replyReady(gate, { kind: "stores", decisions: gate.stores.map((s) => ({ storeId: s.storeId, action: "counter" as const, fileName: "", takenOn: "2026-07-06" })) })).toBe(false);
    // Only a real calendar date: the services refuse a non-canonical date on write.
    expect(replyReady(gate, { kind: "stores", decisions: gate.stores.map((s) => ({ storeId: s.storeId, action: "counter" as const, fileName: "a.jpg", takenOn: "2026-02-30" })) })).toBe(false);
    expect(middayOn("2026-07-06")).toBe("2026-07-06T12:00:00+04:00");
    expect(replyReady(gate, { kind: "note", body: "  " })).toBe(false);
  });
});

describe("Act 8 on Faisal's desk: the Deadline Shepherd's countdown and reminder for Ramadan Hydration 2027", () => {
  it("lists the terms to accept newest first, then counts down the readiness window and reminds at T−1h", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const rania = { kind: "human" as const, personId: "ps-rania" };
    const RH = "PRM-2027-0007";
    const lines = await svc.promotions.lines(RH);
    await svc.promotions.updateDraft(RH, { lines: lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty })), agreeProposal: true }, rania);
    await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
    await approveThrough(svc, RH, { funds: "With the reallocation" });
    await svc.execution.generateTerms(RH, rania);
    await svc.execution.sendTerms("TT-2027-0007", rania);
    // regress-01 (D115): sent terms are offered once the activity waits at Customer acceptance (the agreement issued).
    expect(retailDeskView(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate").termsToAccept.map((t) => t.id)).toEqual(["TT-2026-0152"]);
    await svc.tradeActivities.confirm(RH, { byPersonId: "ps-rania" });
    expect(retailDeskView(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate").termsToAccept.map((t) => t.id)).toEqual(["TT-2027-0007", "TT-2026-0152"]);
    await svc.execution.acceptTerms("TT-2027-0007", { byPersonId: "ps-faisal", slotsCommitted: "Gondola ends in all 14 stores" });
    const desk = retailDeskView(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate");
    expect(desk.readiness.map((r) => [r.promotionName, r.stores, r.countdown.label, r.phase])).toEqual([
      ["Ramadan Hydration 2027", 14, "Closes in 3 days 9 h", "open"],
      ["Autumn Crisps Display", 5, "Closes in 3 days 9 h", "open"]
    ]);
    const reminder = retailDeskView(svc.debugWorld(), "2026-09-27T17:00:00+04:00", "rp-palmgate").readiness[0];
    expect([reminder.phase, reminder.countdown.label, reminder.countdown.tone]).toEqual(["reminder", "Reminder · closes in 1 h", "attention"]);
    expect(retailDeskView(svc.debugWorld(), "2026-09-27T18:00:00+04:00", "rp-palmgate").readiness).toEqual([]);
  });
});
