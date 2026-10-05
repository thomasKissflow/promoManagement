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
  fake.calls.slice(from).filter((c) => c.ok && /\/(submit|reject|sendback|withdraw)$/.test(c.path.split("?")[0] ?? "")).map((c) => c.path.split("/").at(-1));

// D22 is applied on the live app (25 Sep): the pre-D22 refusal tests were retired; the submit and claim-close walks below run with D22 applied.

describe("Kissflow writes: dates", () => {
  it("un-shifts every date by the world offset and writes DateTimes in UTC without milliseconds", async () => {
    const offset = 3 * DAY_MS;
    const { svc, fake } = setup({ d22Applied: true }, offset);
    const start = shiftIso(T("2027-03-10"), offset), end = shiftIso(T("2027-03-20"), offset);
    const p = await svc.promotions.createDraft({ name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start, end, seasonalWindowId: null, objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] }, rania);
    expect(p.start).toBe(T("2027-03-13"));
    expect(fake.item("promotion", p.id)).toMatchObject({ Start_Date: "2027-03-10", End_Date: "2027-03-20", _current_step: "Request" });
    const log = fake.rows("activityLog").at(-1);
    expect(log?.Occurred_At).toBe("2026-09-24T05:00:00Z");
    await svc.promotions.setHold(p.id, { hold: true, reason: "Above the hold share.", by: { kind: "agent", agent: "budget_guardian" } });
    expect(fake.item("promotion", p.id)).toMatchObject({ On_Hold: true, Held_At: "2026-09-24T05:00:00Z", Held_By: "Budget Guardian" });
    // The simulated Kissflow refuses milliseconds, as the live tenant does.
    await expect(fake.api("POST", `/form/2/{acc}/PG_Activity_Log_A00/batch`, [{ Log_Title: "x", Occurred_At: "2026-09-24T05:00:00.123Z", _is_created: true }])).rejects.toThrow(/without milliseconds/);
  });
});

describe("Kissflow writes: process walks", () => {
  // Rebase T2.3: PG Promotion is PG Trade Activity on the T2.1 graph. The legacy writes still work on it: their stage code
  // follows the legacy pair (services/legacyStage.ts followLegacyWrite, D95) and the writer walks the native steps to it.
  it("walks Act 7's legacy path on the trade-activity graph: Request, Funds review, the level the Lean routing names, Approved", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const from = fake.calls.length;
    // The legacy three-party agreement lives in the optional principal pre-agreement step now: at Request it waits.
    const r = await svc.promotions.updateDraft("PRM-2027-0007", { partnerCommitment: "14 gondola ends", agreeProposal: true }, rania);
    expect(r.stage).toBe("budget");
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _status: "Draft", _current_step: "Request" });
    expect(fake.item("promotion", "PRM-2027-0007")?.Principal_Agreed_On).toBeUndefined();
    await svc.promotions.submit("PRM-2027-0007", rania);
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _current_step: "Funds review", Funds_Review_Required: "Yes", Stage_Code: "ACT.FUNDS", Level_4_Approver: [{ _id: "UsFakeApiUser" }] });
    await svc.promotions.approveFunds("PRM-2027-0007", { byPersonId: "ps-arjun", note: "Within envelope after reallocation", next: "authority" });
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _current_step: "Approval level 4", Funds_Decision_Note: "Within envelope after reallocation" });
    await svc.promotions.approveAuthority("PRM-2027-0007", { byPersonId: "ps-tariq", note: "Approve with note" });
    // Request, Funds review, Approval level 4, the principal's step (the legacy path has no principal decision, so the return is skipped).
    expect(steps(fake, from)).toEqual(["submit", "submit", "submit", "submit"]);
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _current_step: "Approved" });
    // The world a fresh read builds from Kissflow agrees with the screen's.
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    const local = svc.debugWorld().promotions.find((p) => p.id === "PRM-2027-0007");
    expect(reread.world.promotions.find((p) => p.id === "PRM-2027-0007")).toMatchObject({ stage: local?.stage, status: local?.status, plannedSpend: local?.plannedSpend, tradeActivity: { stageCode: "ACT.APPROVED", levels: local?.tradeActivity?.levels.map((l) => ({ approverIds: l.approverIds })) } });
    expect(reread.integrity).toEqual([]);
  });

  it("walks a legacy funds approval through the levels to Approved, withdraws a legacy reject (Reject is hidden on business steps), and sends back to Request", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    await svc.promotions.approveFunds("PRM-2026-0163", { byPersonId: "ps-arjun", next: "none" });
    expect(fake.item("promotion", "PRM-2026-0163")).toMatchObject({ _current_step: "Approved" });
    const from = fake.calls.length;
    await svc.promotions.reject("PRM-2026-0166", { byPersonId: "ps-tariq", note: "Overlaps the Ramadan plan" });
    expect(steps(fake, from)).toEqual(["withdraw"]);
    expect(fake.item("promotion", "PRM-2026-0166")).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "Overlaps the Ramadan plan", Type: "withdraw" }] });
    await svc.promotions.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer" });
    expect(fake.item("promotion", "PRM-2026-0170")).toMatchObject({ _current_step: "Request", Funds_Decision_Note: "Trim the flyer" });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.promotions.filter((p) => ["PRM-2026-0163", "PRM-2026-0166", "PRM-2026-0170"].includes(p.id)).map((p) => [p.id, p.stage, p.status, p.tradeActivity?.stageCode])).toEqual([
      ["PRM-2026-0163", "publish", "approved", "ACT.APPROVED"], ["PRM-2026-0166", "approve", "rejected", "ACT.CANCELLED"], ["PRM-2026-0170", "build", "sent_back", "ACT.REQ"]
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

// The six failures of the first live kf:contract run (25 Sep), each reproduced on the simulated Kissflow and fixed.
describe("Kissflow writes: the live contract run of 25 Sep", () => {
  const eid = { name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start: T("2027-03-10"), end: T("2027-03-20"), seasonalWindowId: null, objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] };

  it("reads an item again through its open step: a finished step's instance answers Completed, as live", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const funds = fake.idMap().activityInstance.get(fake.idMap().byBusinessId.promotion.get("PRM-2026-0170") as string) as string;
    await svc.promotions.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer" });
    await svc.promotions.submit("PRM-2026-0170", rania);
    const itemId = fake.idMap().byBusinessId.promotion.get("PRM-2026-0170") as string;
    // Through the Funds review instance the item was at, now finished: the instance's own status, the item's real step.
    expect(await fake.api("GET", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${funds}?_response_type=full`)).toMatchObject({ _status: "Completed", _current_step: "Funds review" });
    expect(fake.item("promotion", "PRM-2026-0170")).toMatchObject({ _status: "InProgress", _current_step: "Funds review" });
  });

  it("promotions.sendBack: sends back through the step's send-back path ({ Note, _id }); a step name answers 500, as live", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const from = fake.calls.length;
    await svc.promotions.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer" });
    const calls = fake.calls.slice(from).map((c) => `${c.method} ${c.path.split("?")[0]?.split("/").slice(-2).join("/")}`);
    expect(calls).toContain("GET sendback/path");
    const sent = fake.calls.slice(from).find((c) => c.method === "POST" && c.path.endsWith("/sendback"));
    expect(sent?.body).toMatchObject({ Note: "Trim the flyer", _id: expect.stringMatching(/^Ai/) });
    expect(fake.item("promotion", "PRM-2026-0170")).toMatchObject({ _status: "InProgress", _current_step: "Request", _note: [{ Note: "Trim the flyer", Type: "sendback" }] });
    // The body the first live run sent: the simulated Kissflow answers it as the tenant did.
    const itemId = fake.idMap().byBusinessId.promotion.get("PRM-2026-0163") as string;
    const aiid = fake.idMap().activityInstance.get(itemId) as string;
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}/sendback`, { Comment: "x", Step: "Request" })).rejects.toThrow(/500 process processError/);
    // Resubmitting walks Request again, back to Funds review.
    await svc.promotions.submit("PRM-2026-0170", rania);
    expect(fake.item("promotion", "PRM-2026-0170")).toMatchObject({ _current_step: "Funds review" });
  });

  it("promotions.reject on the trade-activity graph: a fresh draft is submitted to Funds review in one submit, then withdrawn with its { Note } (Reject is hidden there, P7)", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const p = await svc.promotions.createDraft(eid, rania);
    const from = fake.calls.length;
    await svc.promotions.submit(p.id, rania);
    expect(steps(fake, from)).toEqual(["submit"]);
    expect(fake.item("promotion", p.id)).toMatchObject({ _status: "InProgress", _current_step: "Funds review" });
    const itemId = fake.idMap().byBusinessId.promotion.get(p.id) as string;
    const aiid = fake.idMap().activityInstance.get(itemId) as string;
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}/reject`, { Note: "x" })).rejects.toThrow(/400 KISSFLOW_ERROR_050312 .*restricted at this step/);
    await svc.promotions.reject(p.id, { byPersonId: "ps-arjun", note: "Outside the Eid window" });
    expect(fake.item("promotion", p.id)).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "Outside the Eid window", Type: "withdraw" }] });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.promotions.find((x) => x.id === p.id)).toMatchObject({ status: "rejected", tradeActivity: { stageCode: "ACT.CANCELLED" } });
  });

  // Rewritten for rebase T3.3 (D53): PG Claim is PG Deduction. A line decision no longer walks the legacy Validation →
  // Write-off Approval → Settlement steps: the deduction stays at Matching, and Phase 3's close (Close outcome Dispute)
  // completes it through the conditional Close step; Write-off approval never runs in Phase 3.
  it("disputes.resolve / a write-off: the deduction stays at Matching; its close walks the conditional Close step to Completed (Write-off approval never runs)", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const from = fake.calls.length;
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 168_000, by: mariam });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "write_off", amount: 22_800, by: mariam, note: "Below the recovery threshold" });
    expect(steps(fake, from)).toEqual([]);
    expect(fake.item("claim", "DN-PG-2291")).toMatchObject({ _current_step: "Matching", Write_off_Amount: 22_800 });
    // D91: the matched lines link to Summer Chill before the close (the link stays at Matching).
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
    expect(fake.item("claim", "DN-PG-2291")).toMatchObject({ _current_step: "Matching" });
    const beforeClose = fake.calls.length;
    await svc.claims.closeDeduction("DN-PG-2291", { byPersonId: "ps-mariam", outcome: "dispute" });
    expect(steps(fake, beforeClose)).toEqual(["submit", "submit"]); // Matching, Close
    expect(fake.item("claim", "DN-PG-2291")).toMatchObject({ _status: "Completed", Close_Outcome: ["Dispute"] });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.claims.find((c) => c.id === "DN-PG-2291")).toMatchObject({ status: "closed", deduction: { stageCode: "DED.DONE", closeOutcome: "dispute" } });
  });

  it("claimPacks.confirm and recordPayment: the pack is walked through Statement of Account to Payment Confirmation, then closed", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const pack = await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    const from = fake.calls.length;
    await svc.claimPacks.confirm(pack.id, { byPersonId: "ps-daniel" });
    expect(steps(fake, from)).toEqual(["submit", "submit"]); // Principal Confirmation, Statement of Account
    expect(fake.item("claimPack", pack.id)).toMatchObject({ _status: "InProgress", _current_step: "Payment Confirmation", Statement_Number: "SOA-2026-014" });
    await svc.claimPacks.recordPayment(pack.id, { byPersonId: "ps-mariam", amount: 300_200, reference: "PAY-1", proofDocumentName: "p.pdf" });
    expect(fake.item("claimPack", pack.id)).toMatchObject({ _status: "Completed" });
  });

  it("agents.undo of a discarded draft: Kissflow cannot reject or withdraw a never-submitted draft, so it is re-titled [RETIRED] where it stands, never deleted", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const itemId = fake.idMap().byBusinessId.promotion.get("PRM-2027-0007") as string;
    const aiid = fake.idMap().activityInstance.get(itemId) as string;
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _status: "Draft", _current_step: "Request" });
    await expect(fake.api("POST", `/process/2/{acc}/PG_Promotion_A00/${itemId}/${aiid}/reject`, { Note: "x" })).rejects.toThrow(/400 KISSFLOW_ERROR_050202 .*permission to submit this item anymore/);
    const from = fake.calls.length;
    await svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" });
    // Submitting it would walk an unrouted draft past every level to Approved, where Withdraw is hidden: it stays a draft.
    expect(steps(fake, from)).toEqual([]);
    expect(fake.calls.slice(from).some((c) => (c.method as string) === "DELETE")).toBe(false);
    expect(fake.item("promotion", "PRM-2027-0007")).toMatchObject({ _status: "Draft", _current_step: "Request", Promotion_Title: "[RETIRED] Ramadan Hydration 2027" });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.promotions.find((p) => p.id === "PRM-2027-0007")).toMatchObject({ name: "Ramadan Hydration 2027", status: "withdrawn", tradeActivity: { stageCode: "ACT.CANCELLED" } });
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

describe("Kissflow writes: a live AI text survives a reload", () => {
  it("keeps the facts fingerprint in Output_JSON, so the next session reuses the text instead of generating and saving it again", async () => {
    const { svc, fake } = setup({ d22Applied: true });
    const live = { factsKey: "facts-v1", inputTokens: 900, outputTokens: 120, latencyMs: 1400 };
    const saved = await svc.learning.saveAiOutput({ kind: "review_verdict", recordRef: { kind: "scorecard", id: "SC-PRM-2026-0142" }, tag: "AI + rules", state: "ready", model: "gemini-test", basis: "facts", generatedAt: "2026-09-24T09:00:00+04:00", text: "Verdict", textAr: null, live }, rania);
    const row = fake.rows("aiOutput").at(-1);
    expect(JSON.parse(String(row?.Output_JSON))).toEqual({ live: { factsKey: "facts-v1", latencyMs: 1400 } });
    expect([row?.Tokens_In, row?.Tokens_Out]).toEqual([900, 120]);
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.aiOutputs.find((o) => o.id === saved.id)?.live).toEqual(live);
  });
});
