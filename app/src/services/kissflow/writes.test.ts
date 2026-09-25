// The write side of the Kissflow services over the simulated Kissflow: the D22 refusal, dates un-shifted on the way
// out, the step walks (parallel arms, conditional steps, reject, send-back), read-back, retry safety, and nothing
// ever deleted. The shared contract (contract-suite.ts, activity-suite.ts) proves the rules; these prove the Kissflow side.
import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/types";
import { DAY_MS, shiftIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { shiftWorld } from "@/seed/shift";
import { buildSeedWorld } from "@/seed/world";
import { ServiceError } from "../contracts";
import { kissflowFactory } from "../factories";
import { createFakeKissflow, type FakeKissflow, type FakeOptions } from "./fakeTransport";
import { hydrate, noSeriesCache } from "./hydrate";
import { createKissflowServices, type KissflowServices } from "./index";

const rania: Actor = { kind: "human", personId: "ps-rania" };
const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const T = (date: string) => `${date}T00:00:00+04:00`;

/** Services over a fresh simulated Kissflow seeded with the design-date world; the app's world shifted by `offsetMs`. */
function setup(opts: FakeOptions = {}, offsetMs = 0): { svc: KissflowServices; fake: FakeKissflow } {
  const fake = createFakeKissflow(opts);
  fake.seedWorld(buildSeedWorld());
  const now = Date.parse(DEMO_DESIGN_NOW) + offsetMs;
  const svc = createKissflowServices({
    transport: fake,
    hydrated: { world: shiftWorld(buildSeedWorld(), offsetMs), ids: fake.idMap(), flows: [], warnings: [], integrity: [], offsetMs, ms: 0, loadedAt: DEMO_DESIGN_NOW },
    clock: { now: () => now, worldOffsetMs: offsetMs }
  });
  return { svc, fake };
}
const steps = (fake: FakeKissflow, from = 0) =>
  fake.calls.slice(from).filter((c) => c.ok && /\/(submit|reject|sendback)$/.test(c.path.split("?")[0] ?? "")).map((c) => c.path.split("/").at(-1));

describe("Kissflow writes: D22 (step-Mandatory routing helpers)", () => {
  it("refuses a submit honestly while D22 is pending, keeps the screen as it was, and a retry after D22 continues from Build", async () => {
    const { svc, fake } = setup({ d22Applied: false });
    const err = await svc.promotions.submit("PRM-2026-0174", rania).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServiceError);
    expect((err as ServiceError).code).toBe("invalid_state");
    expect((err as ServiceError).message).toMatch(/refused to save Authority Required and Required Authority Level on PG Promotion PRM-2026-0174 at the Build step/);
    expect((err as ServiceError).message).toMatch(/Decision D22 makes them Editable/);
    expect((err as ServiceError).message).toMatch(/Already saved in Kissflow: .*submitted at Proposal/);
    expect((await svc.promotions.get("PRM-2026-0174"))?.status).toBe("draft");
    expect(fake.item("promotion", "PRM-2026-0174")).toMatchObject({ _status: "InProgress", _current_step: "Build" });
    fake.options.d22Applied = true;
    const again = await svc.promotions.submit("PRM-2026-0174", rania);
    expect(again).toMatchObject({ status: "pending_funds", stage: "approve" });
    expect(fake.item("promotion", "PRM-2026-0174")).toMatchObject({ _current_step: "Funds Approval", Authority_Required: 1, Required_Authority_Level: 2 });
  });

  it("refuses to close a claim while Write-off Amount is Mandatory at Validation, and sends nothing for the line first", async () => {
    const { svc, fake } = setup({ d22Applied: false });
    await svc.claims.ingestDocument({ documentNumber: "DF-CLM-0640", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "DF-CLM-0640.xlsx", documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0640-1", periodStart: T("2026-08-17"), periodEnd: T("2026-09-13"), claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
    expect(fake.item("claim", "DF-CLM-0640")).toMatchObject({ _current_step: "Validation" });
    await expect(svc.claims.decideLine({ lineId: "DF-CLM-0640-L1", action: "accept", amount: 4_000, by: mariam })).rejects.toThrow(/Write off Amount .*Validation step.*D22/);
    expect((await svc.claims.get("DF-CLM-0640"))?.status).toBe("open");
    expect(fake.item("claimLine", "DF-CLM-0640-L1")).toMatchObject({ Accepted_Amount: 0 });
  });
});

describe("Kissflow writes: dates", () => {
  it("un-shifts every date by the world offset and writes DateTimes in UTC without milliseconds", async () => {
    const offset = 3 * DAY_MS;
    const { svc, fake } = setup({ d22Applied: true }, offset);
    const start = shiftIso(T("2027-03-10"), offset), end = shiftIso(T("2027-03-20"), offset);
    const p = await svc.promotions.createDraft({ name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start, end, seasonalWindowId: null, objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] }, rania);
    expect(p.start).toBe(T("2027-03-13"));
    expect(fake.item("promotion", p.id)).toMatchObject({ Start_Date: "2027-03-10", End_Date: "2027-03-20", _current_step: "Proposal" });
    const log = fake.rows("activityLog").at(-1);
    expect(log?.Occurred_At).toBe("2026-09-24T05:00:00Z");
    await svc.promotions.setHold(p.id, { hold: true, reason: "Above the hold share.", by: { kind: "agent", agent: "budget_guardian" } });
    expect(fake.item("promotion", p.id)).toMatchObject({ On_Hold: true, Held_At: "2026-09-24T05:00:00Z", Held_By: "Budget Guardian" });
    // The simulated Kissflow refuses milliseconds, as the live tenant does.
    await expect(fake.api("POST", `/form/2/{acc}/PG_Activity_Log_A00/batch`, [{ Log_Title: "x", Occurred_At: "2026-09-24T05:00:00.123Z", _is_created: true }])).rejects.toThrow(/without milliseconds/);
  });
});

describe("Kissflow writes: process walks", () => {
  it("walks Act 7 through both agreement arms, Build, Funds and the conditional Authority step, one submit per step", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const from = fake.calls.length;
    await svc.promotions.updateDraft("PRM-2027-0007", { partnerCommitment: "14 gondola ends", agreeProposal: true }, rania);
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _current_step: "Build", Principal_Agreed_On: "2026-09-24", Retail_Partner_Agreed_On: "2026-09-24", Agreed_Slots: "14 gondola ends" });
    await svc.promotions.submit("PRM-2027-0007", rania);
    await svc.promotions.approveFunds("PRM-2027-0007", { byPersonId: "ps-arjun", note: "Within envelope after reallocation", next: "authority" });
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _current_step: "Authority Approval", Authority_Required: 1, Funds_Decision_Note: "Within envelope after reallocation" });
    await svc.promotions.approveAuthority("PRM-2027-0007", { byPersonId: "ps-tariq", note: "Approve with note" });
    expect(steps(fake, from)).toEqual(["submit", "submit", "submit", "submit", "submit", "submit"]);
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _current_step: "Publish Terms", Authority_Decision_Note: "Approve with note", Authority_Approved_On: "2026-09-24" });
    // The world a fresh read builds from Kissflow agrees with the screen's.
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    const local = svc.debugWorld().promotions.find((p) => p.id === "PRM-2027-0007");
    expect(reread.world.promotions.find((p) => p.id === "PRM-2027-0007")).toMatchObject({ stage: local?.stage, status: local?.status, partnerCommitment: "14 gondola ends", proposalAgreedAt: T("2026-09-24"), plannedSpend: local?.plannedSpend });
    expect(reread.integrity).toEqual([]);
  });

  it("lets Kissflow skip the Authority step when the matrix needs none, rejects with the note, and sends back to Build", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    await svc.promotions.approveFunds("PRM-2026-0163", { byPersonId: "ps-arjun", next: "none" });
    expect(fake.item("promotion", "PRM-2026-0163")).toMatchObject({ _current_step: "Publish Terms" });
    await svc.promotions.reject("PRM-2026-0166", { byPersonId: "ps-tariq", note: "Overlaps the Ramadan plan" });
    expect(fake.item("promotion", "PRM-2026-0166")).toMatchObject({ _status: "Rejected", Authority_Decision_Note: "Overlaps the Ramadan plan" });
    await svc.promotions.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer" });
    expect(fake.item("promotion", "PRM-2026-0170")).toMatchObject({ _current_step: "Build", Funds_Decision_Note: "Trim the flyer" });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.promotions.filter((p) => ["PRM-2026-0163", "PRM-2026-0166", "PRM-2026-0170"].includes(p.id)).map((p) => [p.id, p.stage, p.status])).toEqual([
      ["PRM-2026-0163", "publish", "approved"], ["PRM-2026-0166", "approve", "rejected"], ["PRM-2026-0170", "build", "sent_back"]
    ]);
  });

  it("closes a claim through Validation and Settlement once every line is decided, and moves a dispute card", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    await svc.disputes.move("DSP-2026-030", "with_retailer", mariam);
    expect(fake.item("dispute", "DSP-2026-030")).toMatchObject({ _status_name: "With Counterparty" });
    await svc.disputes.resolve("DSP-2026-030", { byPersonId: "ps-mariam", recovered: 6_000, accepted: 0, writtenOff: 0 });
    expect(fake.item("dispute", "DSP-2026-030")).toMatchObject({ _status_name: "Resolved", Recovered_Amount: 6_000 });
    const pack = await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    await svc.claimPacks.confirm(pack.id, { byPersonId: "ps-daniel" });
    expect(fake.item("claimPack", pack.id)).toMatchObject({ _current_step: "Payment Confirmation", Statement_Number: "SOA-2026-014", Pack_Amount: 300_200 });
    await svc.claimPacks.recordPayment(pack.id, { byPersonId: "ps-mariam", amount: 300_200, reference: "PAY-1", proofDocumentName: "p.pdf" });
    expect(fake.item("claimPack", pack.id)).toMatchObject({ _status: "Completed", Payment_Amount: 300_200 });
  });
});

describe("Kissflow writes: read-back, retry, nothing deleted", () => {
  it("does not update the screen when Kissflow reads back something else", async () => {
    const { svc } = setup({ d22Applied: true, dropFields: ["Hold_Reason"] });
    await expect(svc.promotions.setHold("PRM-2026-0172", { hold: true, reason: "Above the hold share.", by: { kind: "agent", agent: "budget_guardian" } })).rejects.toThrow(/read back different values for Hold Reason; the screen was not updated/);
    expect((await svc.promotions.get("PRM-2026-0172"))?.hold ?? null).toBeNull();
  });

  it("retries safely: a create whose answer was lost is found by its key, never created twice", async () => {
    let lose = true;
    const { svc, fake } = setup({ d22Applied: true, failWhen: (c) => (lose && c.method === "POST" && c.path.includes("PG_Evidence_A00/batch") ? ((lose = false), { status: 502, message: "Bad gateway", after: true }) : undefined) });
    const input = { visitId: null, promotionId: "PRM-2026-0149", storeId: "st-pg-mirdif", capturedBy: { kind: "field" as const, personId: "ps-joel" }, lat: 25.218, lng: 55.421, geofence: "inside" as const, photo: { kind: "illustration" as const, seed: "t", display: true, priceTag: "promo" as const, brandHue: 150 }, verdicts: [], source: "pending" as const, aiConfidence: null };
    const ev = await svc.execution.addEvidence(input, { kind: "human", personId: "ps-joel" });
    expect(fake.rows("evidence").filter((r) => String(r.Evidence_Title).startsWith(`${ev.id} `))).toHaveLength(1);
    expect(fake.rows("activityLog").filter((r) => r.Action === "evidence.captured").length).toBe(1);
  });

  it("retires the lines a plan edit drops (retitled, never deleted), and a fresh read leaves them out", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const before = fake.rows("promotionLine").length;
    await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-display", skuId: null, storeId: "st-pg-al-barsha", plannedQty: 4, unitRate: 5_000, targetQty: 1_200, note: null }] }, rania);
    expect(fake.rows("promotionLine")).toHaveLength(before);
    expect(fake.rows("promotionLine").filter((r) => String(r.Line_Title).startsWith("[RETIRED] PRM-2026-0172-"))).toHaveLength(15);
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.promotionLines.filter((l) => l.promotionId === "PRM-2026-0172").map((l) => [l.id, l.plannedSpend])).toEqual([["PRM-2026-0172-L1", 20_000]]);
    expect(integrityErrors(reread.world)).toEqual([]);
  });

  it("writes one PG Activity Log row per write, pointing at the record it is about", async () => {
    const f = kissflowFactory();
    const svc = f.make();
    const fake = f.fakeOf(svc);
    await svc.activity.append({ actor: rania, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-0142" }, summary: "Called Faisal", note: null });
    const row = fake.rows("activityLog").at(-1);
    expect(row).toMatchObject({ Action: "note.added", Record_Type: "Promotion", Record_Number: "PRM-2026-0142", Actor_Name: "Rania Aziz", Detail: "Called Faisal" });
    expect(row?.Record_Id).toBe(fake.idMap().byBusinessId.promotion.get("PRM-2026-0142"));
  });
});
