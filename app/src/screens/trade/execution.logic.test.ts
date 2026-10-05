import { describe, expect, it } from "vitest";
import { envelopePosition, executionStatus } from "@/domain/engines";
import type { Actor } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { cockpitView } from "../executive/cockpit.logic";
import { captureInput, captureView, demoLocation, fixAtCapture, illustrativeChecks } from "../field/capture.logic";
import { ACT9_PROMOTION_ID, act9Target, runSimulation, simulationPlan } from "../shared/fieldActivity.logic";
import { legendSentence } from "@/ui/map/storeMap.logic";
import { executionView, storeMapPoints, storesByCity } from "./execution.logic";
import { approveThrough } from "@/services/approvals.testkit";

const RH = ACT9_PROMOTION_ID;
const rania: Actor = { kind: "human", personId: "ps-rania" };
const SENTENCE = "12 of 14 stores verified; 1 price issue; 1 store not yet visited";

function demo(): { svc: DemoServices; set: (iso: string) => void; asOf: () => string } {
  let now = Date.parse(DEMO_DESIGN_NOW);
  const svc = createDemoServices({ clock: { now: () => now, worldOffsetMs: 0 }, storage: memoryStore() });
  return { svc, set: (iso) => (now = Date.parse(iso)), asOf: () => toDubaiIso(now) };
}

/** Acts 6–9 through the services: Ramadan approved and Scheduled, the fast-forward, then Joel's visit at Al Barsha. */
async function throughAct9(d: ReturnType<typeof demo>): Promise<void> {
  const lines = await d.svc.promotions.lines(RH);
  const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await d.svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true }, rania);
  await d.svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
  await approveThrough(d.svc, RH, { funds: "With the reallocation" });
  await d.svc.execution.generateTerms(RH, rania);
  await d.svc.execution.sendTerms("TT-2027-0007", rania);
  // Sending to a portal customer issues the agreement (TermsPanel): the activity moves on to the customer's acceptance.
  await d.svc.tradeActivities.confirm(RH, { byPersonId: "ps-rania" });
  await d.svc.execution.acceptTerms("TT-2027-0007", { byPersonId: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores from 8 Feb 2027" });
  const w = d.svc.debugWorld();
  const p = w.promotions.find((x) => x.id === RH);
  if (p === undefined) throw new Error("no Ramadan");
  d.set(act9Target(p));
  await runSimulation(d.svc, p, simulationPlan(w, p, act9Target(p)));
  d.set("2027-03-04T10:52:00+04:00");
  const visitId = "VS-2027-0007-al-barsha";
  const v = captureView(d.svc.debugWorld(), visitId);
  if (v === null) throw new Error("no visit");
  await d.svc.execution.addEvidence(captureInput(v, fixAtCapture(demoLocation(v.store, visitId), "demo", v.store, v.radiusM), illustrativeChecks(v.rangeSize), "ps-joel", d.asOf()), { kind: "human", personId: "ps-joel" });
  await d.svc.execution.logUpdate(visitId, { byPersonId: "ps-joel", text: "Price tag is wrong, store manager will fix by 4 pm", issue: { check: "price", owner: "store manager", dueAt: "2027-03-04T16:00:00+04:00" } });
  await d.svc.execution.recordVisit(visitId, { byPersonId: "ps-joel", checklist: v.visit.checklist.map((c) => ({ ...c, done: true })), note: "Price tag is wrong, store manager will fix by 4 pm" });
}

describe("Trade · Execution", () => {
  it("on the seed, shows Back to School Hair Care's live status and the Souqline display promotion", () => {
    const w = buildSeedWorld();
    const v = executionView(w, DEMO_DESIGN_NOW);
    const hair = v.promotions.find((x) => x.promotion.id === "PRM-2026-0149");
    expect(hair?.status.text).toBe(SENTENCE);
    expect(hair?.stores).toHaveLength(14);
    expect(hair?.issues.map((i) => [i.storeName, i.label])).toEqual([["Palmgate Deira", "Price tag wrong"], ["Palmgate Mirdif", "Not yet visited"]]);
    expect(hair?.chaser.lines.map((l) => [l.storeName, l.action, l.reason])).toEqual([
      ["Palmgate Mirdif", "nudge", "Visit due today and no photo yet."],
      ["Palmgate Deira", "nudge", "The window closes in 5 days."]
    ]);
  });
  it(`after Acts 6–9 reads exactly "${SENTENCE}" for Ramadan Hydration 2027, with Joel's words on the price issue`, async () => {
    const d = demo();
    await throughAct9(d);
    const w = d.svc.debugWorld();
    const v = executionView(w, d.asOf());
    expect(v.promotions.map((x) => x.promotion.id)).toEqual([RH]);
    const rh = v.promotions[0];
    expect(rh.status.text).toBe(SENTENCE);
    const p = w.promotions.find((x) => x.id === RH);
    if (p === undefined) throw new Error("no Ramadan");
    expect(rh.status).toEqual(executionStatus(p, w.evidence, w.storeVisits));
    expect([rh.daysLeft, rh.simulatedPhotos, rh.photos[0].storeName, rh.photos[0].simulated]).toEqual([6, 12, "Palmgate Al Barsha", false]);
    expect(rh.issues.map((i) => [i.storeName, i.label, i.update?.text ?? null, i.update?.issue?.dueAt ?? null, i.update?.byName ?? null])).toEqual([
      ["Palmgate Al Barsha", "Price tag wrong", "Price tag is wrong, store manager will fix by 4 pm", "2027-03-04T16:00:00+04:00", "Joel Fernandes"],
      ["Palmgate Mirdif", "Not yet visited", null, null, null]
    ]);
    expect(rh.issues[1].nextVisitAt).toBe("2027-03-05T10:00:00+04:00");
    expect(rh.stores.map((s) => s.state).filter((s) => s === "verified")).toHaveLength(12);
    expect(rh.stores.slice(0, 2).map((s) => [s.name, s.state])).toEqual([["Palmgate Al Barsha", "issue"], ["Palmgate Mirdif", "not_visited"]]);
    // The evidence gate on display spend: 12 of 14 stores proven, below the 90% gate; 2 stores' share held if claimed now.
    expect(rh.gate).toMatchObject({ spend: 252_000, coverage: 12 / 14, meetsThreshold: false, heldAmount: 36_000 });
    // The Chaser, on usable photos only (M9), by store name.
    expect(rh.chaser.lines.map((l) => [l.storeName, l.action, l.reason, l.who])).toEqual([
      ["Palmgate Al Barsha", "nudge", "The window closes in 5 days.", "Joel Fernandes"],
      ["Palmgate Mirdif", "nudge", "The window closes in 5 days.", "Joel Fernandes"]
    ]);
    expect(rh.updates.map((u) => [u.storeName, u.byName, u.issue?.check])).toEqual([["Palmgate Al Barsha", "Joel Fernandes", "price"]]);
  });
  it("groups the evidence map by city, the largest first, with each city's verified count", () => {
    const v = executionView(buildSeedWorld(), DEMO_DESIGN_NOW);
    const hair = v.promotions.find((x) => x.promotion.id === "PRM-2026-0149");
    expect(storesByCity(hair?.stores ?? []).map((g) => [g.city, g.verified, g.stores.length])).toEqual([
      ["Dubai", 6, 8],
      ["Abu Dhabi", 2, 2],
      ["Sharjah", 2, 2],
      ["Al Ain", 1, 1],
      ["Ras Al Khaimah", 1, 1]
    ]);
  });
  it("draws the same stores on the map, each by its evidence state, with the store's own coordinates", () => {
    const v = executionView(buildSeedWorld(), DEMO_DESIGN_NOW);
    const hair = v.promotions.find((x) => x.promotion.id === "PRM-2026-0149");
    const points = storeMapPoints(hair?.stores ?? []);
    expect(points).toHaveLength(hair?.stores.length ?? -1);
    expect(points.find((p) => p.id === "st-pg-rak")).toMatchObject({ label: "Palmgate Ras Al Khaimah", city: "Ras Al Khaimah", lat: 25.789, lng: 55.943 });
    const legend = [{ key: "verified", label: "verified" }, { key: "issue", label: "issue" }, { key: "missed", label: "visit missed" }, { key: "not_visited", label: "not yet visited" }];
    const verified = hair?.stores.filter((c) => c.state === "verified").length ?? 0;
    expect(legendSentence(points, legend)).toMatch(new RegExp(`^${verified} verified`));
  });
});

describe("Close: back to the cockpit", () => {
  it("after Acts 6–9 the cockpit shows Ramadan Hydration committed inside the Halden FY27 H1 envelope", async () => {
    const d = demo();
    const before = cockpitView(d.svc.debugWorld(), d.asOf(), d.asOf());
    const rowOf = (v: typeof before) => v.envelopes.flatMap((e) => e.rows).find((r) => r.envelopeId === "env-hal-fy27h1");
    await throughAct9(d);
    const w = d.svc.debugWorld();
    const after = cockpitView(w, d.asOf(), d.asOf());
    const [b, a] = [rowOf(before), rowOf(after)];
    expect((a?.figures.committed ?? 0) - (b?.figures.committed ?? 0)).toBe(610_000);
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    if (env === undefined) throw new Error("no envelope");
    const pos = envelopePosition(env, w);
    expect(a?.utilisation).toBe(pos.utilisation);
    expect(pos.utilisation).toBeLessThan(1);
    const committed = (v: typeof before) => v.spend.find((s) => s.key === "committed")?.amount ?? 0;
    expect(committed(after) - committed(before)).toBe(610_000);
    // Act 6's 97%: AED 1.72M committed before, 2.33M of the 2.4M cap after, still inside the envelope.
    expect([b?.figures.committed, a?.figures.committed, a?.figures.cap, Math.round((a?.utilisation ?? 0) * 100)]).toEqual([1_720_000, 2_330_000, 2_400_000, 97]);
  });
});
