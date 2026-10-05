import { beforeAll, describe, expect, it } from "vitest";
import { readinessPosition } from "@/domain/engines";
import type { Actor } from "@/domain/types";
import { memoryStore, type KeyValueStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { confirmQuantities, entryPlan, initialEntries, parseQty, partnerWindows, readinessWindow, recordReceipts, redispatchText, shepherdView, timeLeft, withStoreNames } from "./readiness.logic";
import { approveThrough } from "@/services/approvals.testkit";

const RH = "PRM-2027-0007";
const rania: Actor = { kind: "human", personId: "ps-rania" };
const at = (iso: string, storage: KeyValueStore) => createDemoServices({ clock: { now: () => Date.parse(iso), worldOffsetMs: 0 }, storage });

/** Acts 6–8 up to Faisal's acceptance, through the services. */
async function ramadanAccepted(svc: DemoServices): Promise<void> {
  const lines = await svc.promotions.lines(RH);
  const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true }, rania);
  await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
  await approveThrough(svc, RH, { funds: "With the reallocation" });
  await svc.execution.generateTerms(RH, rania);
  await svc.execution.sendTerms("TT-2027-0007", rania);
  // Sending to a portal customer issues the agreement (TermsPanel): the activity moves on to the customer's acceptance.
  await svc.tradeActivities.confirm(RH, { byPersonId: "ps-rania" });
  await svc.execution.acceptTerms("TT-2027-0007", { byPersonId: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores from 8 Feb 2027" });
}

describe("readiness helpers", () => {
  it("counts down in the two largest units", () => {
    expect(timeLeft("2026-09-27T18:00:00+04:00", DEMO_DESIGN_NOW)).toBe("3 days 9 h");
    expect(timeLeft("2026-09-27T18:00:00+04:00", "2026-09-27T17:00:00+04:00")).toBe("1 h");
    expect(timeLeft("2026-09-27T18:00:00+04:00", "2026-09-27T16:35:00+04:00")).toBe("1 h 25 min");
    expect(timeLeft("2026-09-27T18:00:00+04:00", "2026-09-27T17:59:30+04:00")).toBe("1 min");
    expect(timeLeft("2026-09-27T18:00:00+04:00", "2026-09-27T18:00:00+04:00")).toBe("");
  });
  it("reads a quantity as a whole number of zero or more, never a blank", () => {
    expect([parseQty("1,200"), parseQty(" 0 "), parseQty(""), parseQty("-1"), parseQty("1.5"), parseQty("ten")]).toEqual([{ state: "ok", qty: 1_200 }, { state: "ok", qty: 0 }, { state: "blank" }, { state: "invalid" }, { state: "invalid" }, { state: "invalid" }]);
  });
  it("names stores in the Shepherd's reasons instead of their ids", () => {
    const w = buildSeedWorld();
    expect(withStoreNames("st-pg-marina is a tier A store.", w.stores)).toBe("Palmgate Dubai Marina is a tier A store.");
    expect(withStoreNames("st-pg-al-ain and st-pg-al-barsha", w.stores)).toBe("Palmgate Al Ain and Palmgate Al Barsha");
  });
  it("on the seed, Autumn Crisps Display's window is open with 5 stores to confirm; Marina is its tier A store", () => {
    const s = shepherdView(buildSeedWorld(), "PRM-2026-0153", DEMO_DESIGN_NOW);
    expect([s.phase, s.countdown.label, s.reasons, s.nonResponders.length]).toEqual(["open", "Closes in 3 days 9 h", ["5 stores have not confirmed quantities."], 5]);
  });
});

describe("Act 8 · stock readiness for Ramadan Hydration 2027 (carry R-3)", () => {
  const storage = memoryStore();
  const svc = at(DEMO_DESIGN_NOW, storage);
  beforeAll(async () => ramadanAccepted(svc));

  it("opens 14 Palmgate stores at acceptance; the ERP stock check flags exactly 2 stores short", () => {
    const w = svc.debugWorld();
    const v = readinessWindow(w, RH, DEMO_DESIGN_NOW);
    expect([v?.rows.length, v?.confirmed, v?.received, v?.locked, v?.confirmBy, v?.checkedAt]).toEqual([14, 0, 0, false, "2026-09-27T18:00:00+04:00", DEMO_DESIGN_NOW]);
    expect(v?.short.length).toBe(2);
    expect(v?.short.map((r) => r.storeName)).toEqual(["Palmgate Al Ain", "Palmgate Ras Al Khaimah"]);
    const engine = w.storeReadiness.filter((r) => r.promotionId === RH).map(readinessPosition).filter((p) => p.stockShortfall > 0);
    expect(v?.short.map((r) => r.position)).toEqual(engine);
    expect(v?.shortCases).toBe(engine.reduce((a, p) => a + p.stockShortfall, 0));
    expect(v?.shepherd).toMatchObject({ phase: "open", countdown: { label: "Closes in 3 days 9 h" }, reasons: ["14 stores have not confirmed quantities."], escalation: null, remindAt: "2026-09-27T17:00:00+04:00" });
  });

  it("confirms 13 stores with Marina left blank, then a receipt 24 cases short at Deira triggers the re-dispatch", async () => {
    const v = readinessWindow(svc.debugWorld(), RH, DEMO_DESIGN_NOW);
    if (v === null) throw new Error("no window");
    const entries: Record<string, string> = { ...initialEntries(v.rows, "quantities"), "RD-2027-0007-marina": "" };
    expect(entries["RD-2027-0007-al-ain"]).toBe("600");
    expect(entryPlan(v.rows, { ...entries, "RD-2027-0007-deira": "-5" }).invalid).toEqual(["Palmgate Deira"]);
    const plan = entryPlan(v.rows, entries);
    expect([plan.ready.length, plan.blank, plan.invalid]).toEqual([13, ["Palmgate Dubai Marina"], []]);
    expect(await confirmQuantities(svc, plan, "ps-faisal")).toBe(13);

    const confirmed = readinessWindow(svc.debugWorld(), RH, DEMO_DESIGN_NOW);
    if (confirmed === null) throw new Error("no window");
    expect(confirmed.confirmed).toBe(13);
    const receipt = entryPlan(confirmed.rows.filter((r) => r.state === "confirmed"), { ...initialEntries(confirmed.rows, "receipt"), "RD-2027-0007-deira": "1176" });
    expect(receipt.ready).toHaveLength(13);
    await recordReceipts(svc, receipt, "ps-faisal");
    const received = readinessWindow(svc.debugWorld(), RH, DEMO_DESIGN_NOW);
    expect(received?.received).toBe(13);
    expect(received?.redispatch).toEqual([{ readinessId: "RD-2027-0007-deira", storeName: "Palmgate Deira", planned: 1_200, received: 1_176, short: 24 }]);
    expect(received?.rows.find((r) => r.storeName === "Palmgate Deira")?.position.receiptVariance).toBe(-24);
    expect(received !== null && redispatchText(received.redispatch[0])).toBe("Palmgate Deira received 1,176 of 1,200 cases: 24 cases short. Re-dispatch requested from Crescent Bay.");
  });

  it("the Shepherd reminds at T−1h and locks at 18:00 on 27 Sep, escalating Marina (tier A) to Trade Marketing by name", async () => {
    const w = svc.debugWorld();
    const remind = shepherdView(w, RH, "2026-09-27T17:00:00+04:00");
    expect([remind.phase, remind.countdown.label, remind.reasons, remind.nonResponders]).toEqual(["reminder", "Reminder · closes in 1 h", ["The window closes within 1 hour. 1 store has not confirmed quantities."], ["Palmgate Dubai Marina"]]);
    const lock = readinessWindow(w, RH, "2026-09-27T18:00:00+04:00");
    expect([lock?.locked, lock?.shepherd.phase, lock?.shepherd.countdown.label]).toEqual([true, "locked", "Locked"]);
    expect(lock?.shepherd.reasons).toEqual(["Window locked. 1 store has not confirmed quantities.", "Palmgate Dubai Marina is a tier A store."]);
    expect(lock?.shepherd.reasons.join(" ")).not.toContain("st-pg-");
    expect(lock?.shepherd.escalation).toBe("Escalated to Trade Marketing (Rania Aziz): Palmgate Dubai Marina is a tier A store and has not confirmed.");
    expect(lock?.rows.find((r) => r.storeName === "Palmgate Dubai Marina")?.state).toBe("locked");
    await expect(at("2026-09-27T18:00:00+04:00", storage).execution.confirmReadiness("RD-2027-0007-marina", { byPersonId: "ps-faisal", confirmedQty: 1_200 })).rejects.toMatchObject({ message: "The confirmation window has closed." });
  });

  it("lists Palmgate's windows with Ramadan first (checked most recently), then Autumn Crisps, then the closed ones", () => {
    const ws = partnerWindows(svc.debugWorld(), "rp-palmgate", DEMO_DESIGN_NOW);
    expect(ws.map((x) => [x.promotionId, x.open, x.unconfirmed])).toEqual([[RH, true, 1], ["PRM-2026-0153", true, 5], ["PRM-2026-0149", false, 0], ["PRM-2026-0142", false, 0]]);
    expect(ws[0].countdown.label).toBe("Closes in 3 days 9 h");
    expect(partnerWindows(svc.debugWorld(), "rp-dunefresh", DEMO_DESIGN_NOW)).toEqual([]);
  });
});
