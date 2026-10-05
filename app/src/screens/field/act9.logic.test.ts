import { describe, expect, it } from "vitest";
import { evidenceChaser, executionStatus, geofenceCheck, isVerified } from "@/domain/engines";
import type { Actor } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { createDemoClock } from "@/demo/clock";
import { ACT9_PROMOTION_ID, act9State, act9Target, fastForwardIntoAct9, isSimulatedEvidence, isSimulatedVisit, isUsablePhoto, merchandiserFor, moveClockTo, nearStore, rangeSize, runSimulation, simulationPlan } from "../shared/fieldActivity.logic";
import { captureInput, captureView, completionChecklist, demoLocation, fixAtCapture, geofenceText, illustrativeChecks, nextVisitId, parseUpdate, skuState, verdictsFrom } from "./capture.logic";
import { chaseWithUsablePhotos, storeTasks, todayView } from "./today.logic";
import { approveThrough } from "@/services/approvals.testkit";

const RH = ACT9_PROMOTION_ID;
const rania: Actor = { kind: "human", personId: "ps-rania" };
/** 4 Mar 2027, 10:40 Dubai: five days before Ramadan Hydration's last day (9 Mar), on the seed's calendar. */
const TARGET = "2027-03-04T10:40:00+04:00";

function demo(startIso = DEMO_DESIGN_NOW): { svc: DemoServices; set: (iso: string) => void; asOf: () => string } {
  let now = Date.parse(startIso);
  const svc = createDemoServices({ clock: { now: () => now, worldOffsetMs: 0 }, storage: memoryStore() });
  return { svc, set: (iso) => (now = Date.parse(iso)), asOf: () => toDubaiIso(now) };
}

/** Acts 6–8 through the services: Ramadan is approved and Scheduled, with readiness open. */
async function ramadanScheduled(svc: DemoServices): Promise<void> {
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

/** The presenter control: move the clock to the target, then write the simulated field activity. */
async function fastForward(d: ReturnType<typeof demo>): Promise<void> {
  const w = d.svc.debugWorld();
  const p = w.promotions.find((x) => x.id === RH);
  if (p === undefined) throw new Error("no Ramadan");
  d.set(act9Target(p));
  await runSimulation(d.svc, p, simulationPlan(w, p, act9Target(p)));
}

describe("Act 9 presenter fast-forward: into Ramadan with simulated field activity", () => {
  it("lands five days before the window's last day, at 10:40 Dubai time", () => {
    const p = buildSeedWorld().promotions.find((x) => x.id === RH);
    expect(p && act9Target(p)).toBe(TARGET);
  });
  it("waits until Ramadan is approved", async () => {
    const d = demo();
    expect(act9State(d.svc.debugWorld(), d.asOf()).kind).toBe("not_approved");
    await ramadanScheduled(d.svc);
    expect(act9State(d.svc.debugWorld(), d.asOf())).toMatchObject({ kind: "ready", target: TARGET });
  });
  it("writes 12 verified stores, today's visit at Al Barsha and a planned visit at Mirdif, labelled, and nothing twice", async () => {
    const d = demo();
    await ramadanScheduled(d.svc);
    const before = d.svc.debugWorld();
    const p = before.promotions.find((x) => x.id === RH);
    if (p === undefined) throw new Error("no Ramadan");
    const plan = simulationPlan(before, p, TARGET);
    expect(plan.filter((s) => s.kind === "evidence")).toHaveLength(12);
    expect(plan.filter((s) => s.kind === "schedule")).toHaveLength(14);
    d.set(TARGET);
    const result = await runSimulation(d.svc, p, plan);
    // Into execution through the activity's own step (readiness, for Faisal, the step's holder of record), never a legacy advance.
    expect(result).toEqual({ visitsPlanned: 14, visitsCompleted: 12, photos: 12, advanced: true, moves: ["Readiness confirmed for Faisal Qureshi on the start date (presenter fast-forward)"] });
    const w = d.svc.debugWorld();
    expect(integrityErrors(w)).toEqual([]);
    const rh = w.promotions.find((x) => x.id === RH);
    expect(rh?.tradeActivity?.stageCode).toBe("ACT.EXEC");
    expect(w.activity.slice(before.activity.length).filter((a) => a.action === "promotion.advanced")).toEqual([]);
    const photos = w.evidence.filter((e) => e.promotionId === RH);
    expect(photos.every((e) => isVerified(e) && isSimulatedEvidence(e) && e.geofence === "inside" && rh !== undefined && isUsablePhoto(e, rh))).toBe(true);
    expect(photos.every((e) => e.capturedAt < TARGET && e.capturedAt >= "2027-02-08T00:00:00+04:00")).toBe(true);
    const visits = w.storeVisits.filter((v) => v.promotionId === RH);
    expect(visits.every(isSimulatedVisit)).toBe(true);
    expect(visits.filter((v) => v.status === "scheduled").map((v) => [v.storeId, v.scheduledFor])).toEqual([
      ["st-pg-al-barsha", "2027-03-04T10:30:00+04:00"],
      ["st-pg-mirdif", "2027-03-05T10:00:00+04:00"]
    ]);
    expect(visits.find((v) => v.storeId === "st-pg-al-barsha")?.merchandiserId).toBe("ps-joel");
    // Every write logged once (BR14), the simulated ones say so.
    const added = w.activity.slice(before.activity.length);
    expect(added).toHaveLength(39);
    expect(added.filter((a) => a.action === "visit.completed").every((a) => a.note === "Simulated field activity (demo fast-forward)")).toBe(true);
    // The rules status before Joel's visit, and the control has nothing left to do.
    expect(executionStatus(rh ?? p, w.evidence, w.storeVisits).text).toBe("12 of 14 stores verified; 2 stores not yet visited");
    expect(simulationPlan(w, rh ?? p, TARGET)).toEqual([]);
    expect(act9State(w, d.asOf()).kind).toBe("done");
  });
  it("places simulated photos beside the store, inside the geofence, the same way every time", () => {
    const w = buildSeedWorld();
    const st = w.stores.find((s) => s.id === "st-pg-deira");
    if (st === undefined) throw new Error("no Deira");
    const a = nearStore(st, "k");
    expect(nearStore(st, "k")).toEqual(a);
    expect(geofenceCheck(a, st, 150).distanceM).toBeLessThanOrEqual(41);
    expect(merchandiserFor(w, "st-pg-al-barsha")).toBe("ps-joel");
    expect(merchandiserFor(w, "st-pg-khalifa-city")).toBe("ps-imran");
    expect(rangeSize(w, "br-halden-chill")).toBe(5);
  });
});

describe("Field · Today", () => {
  it("on the seed, the Chaser nudges Mirdif (due today) and, counting usable photos only, Deira's old-price photo (M9)", () => {
    const w = buildSeedWorld();
    const v = todayView(w, "ps-joel", DEMO_DESIGN_NOW);
    expect(v.nudges.map((n) => [n.storeName, n.reason])).toEqual([
      ["Palmgate Deira", "The window closes in 5 days."],
      ["Palmgate Mirdif", "Visit due today and no photo yet."],
      ["Souqline Al Quoz", "Visit due today and no photo yet."],
      ["Souqline Ras Al Khor", "Visit due today and no photo yet."]
    ]);
    expect(v.nudges[0].photoNote).toBe("A photo was taken, but it is not proof yet: it has an open issue.");
    // The raw engine still sees Deira's photo; only the usable-photo feed chases it.
    const hair = w.promotions.find((p) => p.id === "PRM-2026-0149");
    if (hair === undefined) throw new Error("no hair care");
    const policy = w.agentPolicies.find((x) => x.agent === "evidence_chaser");
    if (policy === undefined) throw new Error("no policy");
    expect(evidenceChaser(hair, w, DEMO_DESIGN_NOW, policy).stores.map((s) => s.storeId)).toEqual(["st-pg-mirdif"]);
    expect(chaseWithUsablePhotos(w, hair, DEMO_DESIGN_NOW).stores.map((s) => s.storeId)).toEqual(["st-pg-mirdif", "st-pg-deira"]);
    expect(v.visits.map((c) => [c.storeName, c.state])).toEqual([["Palmgate Mirdif", "due"], ["Souqline Al Quoz", "due"], ["Souqline Ras Al Khor", "due"]]);
    expect(todayView(w, "ps-imran", DEMO_DESIGN_NOW).nudges).toEqual([]);
  });
  it("lists the promotion's tasks at a store from its plan lines", () => {
    const w = buildSeedWorld();
    const p = w.promotions.find((x) => x.id === RH);
    if (p === undefined) throw new Error("no Ramadan");
    expect(storeTasks(w, p, "st-pg-al-barsha")).toEqual([
      "Gondola end built with the Halden Chill range",
      "Promo price on the tags: Orange 1.5L, Lemon Mint 1.5L, Apple 1.5L",
      "Free goods on display: Mango 1L",
      "Shelf photo taken at the store"
    ]);
  });
  it("after the fast-forward: nudges for Al Barsha and Mirdif by name, Deira done this morning, Al Barsha due, Mirdif tomorrow", async () => {
    const d = demo();
    await ramadanScheduled(d.svc);
    await fastForward(d);
    const v = todayView(d.svc.debugWorld(), "ps-joel", d.asOf());
    expect(v.nudges.map((n) => [n.storeName, n.action, n.reason])).toEqual([
      ["Palmgate Al Barsha", "nudge", "Visit due today and no photo yet."],
      ["Palmgate Mirdif", "nudge", "The window closes in 5 days."]
    ]);
    expect(v.visits.map((c) => [c.storeName, c.state, c.photo, c.visit.scheduledFor.slice(11, 16)])).toEqual([
      ["Palmgate Deira", "done", "verified", "08:30"],
      ["Palmgate Al Barsha", "due", "none", "10:30"]
    ]);
    expect(v.upcoming.map((c) => c.storeName)).toEqual(["Palmgate Mirdif"]);
    expect(nextVisitId(d.svc.debugWorld(), "ps-joel", d.asOf())).toBe("VS-2027-0007-al-barsha");
  });
});

describe("Field · Capture at Palmgate Al Barsha", () => {
  it("reads the typed update with rules: the price issue, the store manager, fixed by 16:00 today", () => {
    expect(parseUpdate("Price tag is wrong, store manager will fix by 4 pm", TARGET)).toEqual({ issue: "price", owner: "store manager", dueAt: "2027-03-04T16:00:00+04:00" });
    expect(parseUpdate("Price tags all fine today", TARGET)).toEqual({ issue: null, owner: null, dueAt: null });
    expect(parseUpdate("Gondola end is missing its banner, manager to fix by 11:30am", TARGET)).toEqual({ issue: "display", owner: "manager", dueAt: "2027-03-04T11:30:00+04:00" });
    expect(parseUpdate("Two SKUs missing from the shelf, fix by noon", TARGET)).toEqual({ issue: "skus", owner: null, dueAt: "2027-03-04T12:00:00+04:00" });
  });
  it("passes the SKU check at 4 in 5 of the range, and labels the verdicts for the tile", () => {
    expect([skuState(5, 5), skuState(4, 5), skuState(3, 5), skuState(0, 5)]).toEqual(["pass", "pass", "warn", "fail"]);
    expect(verdictsFrom(illustrativeChecks(5), 5)).toEqual([
      { check: "display", state: "pass", label: "Display present" },
      { check: "skus", state: "pass", label: "SKUs 4/5" },
      { check: "price", state: "warn", label: "Old price tag" }
    ]);
    expect(completionChecklist([{ label: "Display built", done: true }, { label: "Photo captured", done: false }], true)).toEqual([{ label: "Display built", done: true }, { label: "Photo captured", done: true }]);
  });
  it("computes the geofence at capture: the demo location is inside, a phone in another city is outside", () => {
    const w = buildSeedWorld();
    const st = w.stores.find((s) => s.id === "st-pg-al-barsha");
    if (st === undefined) throw new Error("no store");
    const demoFix = fixAtCapture(demoLocation(st, "VS-2027-0007-al-barsha"), "demo", st, 150);
    expect(demoFix.geofence.verdict).toBe("inside");
    expect(geofenceText(demoFix, st.name)).toMatch(/^At Palmgate Al Barsha: \d+ m from the store, inside the 150 m geofence \(demo location\)$/);
    const away = fixAtCapture({ lat: 25.2, lng: 55.27 }, "device", st, 150);
    expect(away.geofence.verdict).toBe("outside");
    expect(geofenceText(away, st.name)).toMatch(/^Away from Palmgate Al Barsha: .* outside the 150 m geofence \(this phone's location\)$/);
  });
  it("capture, update and complete: Rania's live status reads the storyline sentence", async () => {
    const d = demo();
    await ramadanScheduled(d.svc);
    await fastForward(d);
    d.set("2027-03-04T10:52:00+04:00");
    const visitId = "VS-2027-0007-al-barsha";
    const view = captureView(d.svc.debugWorld(), visitId);
    if (view === null) throw new Error("no visit");
    expect([view.store.name, view.rangeSize, view.radiusM, view.photos.length]).toEqual(["Palmgate Al Barsha", 5, 150, 0]);
    const fix = fixAtCapture(demoLocation(view.store, visitId), "demo", view.store, view.radiusM);
    const input = captureInput(view, fix, illustrativeChecks(view.rangeSize), "ps-joel", d.asOf());
    expect(input).toMatchObject({ source: "rules", aiConfidence: null, geofence: "inside", photo: { priceTag: "old", display: true, brandHue: 40 } });
    await d.svc.execution.addEvidence(input, { kind: "human", personId: "ps-joel" });
    const parsed = parseUpdate("Price tag is wrong, store manager will fix by 4 pm", d.asOf());
    await d.svc.execution.logUpdate(visitId, { byPersonId: "ps-joel", text: "Price tag is wrong, store manager will fix by 4 pm", issue: parsed.issue === null ? null : { check: parsed.issue, owner: parsed.owner, dueAt: parsed.dueAt } });
    await d.svc.execution.recordVisit(visitId, { byPersonId: "ps-joel", checklist: completionChecklist(view.visit.checklist.map((c) => ({ ...c, done: true })), true), note: "Price tag is wrong, store manager will fix by 4 pm" });
    const after = captureView(d.svc.debugWorld(), visitId);
    expect(after?.liveStatus).toBe("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(after?.visit.status).toBe("completed");
    expect(after?.updates).toEqual([{ at: "2027-03-04T10:52:00+04:00", byId: "ps-joel", text: "Price tag is wrong, store manager will fix by 4 pm", channel: "typed", issue: { check: "price", owner: "store manager", dueAt: "2027-03-04T16:00:00+04:00" } }]);
    // The photo with the old price is not proof yet, so the Chaser keeps Al Barsha on Joel's list (M9).
    expect(todayView(d.svc.debugWorld(), "ps-joel", d.asOf()).nudges.map((n) => [n.storeName, n.reason, n.photoNote !== null])).toEqual([
      ["Palmgate Al Barsha", "The window closes in 5 days.", true],
      ["Palmgate Mirdif", "The window closes in 5 days.", false]
    ]);
    expect(integrityErrors(d.svc.debugWorld())).toEqual([]);
  });
});

describe("the shared presenter control (the Act 9 card and the guided demo's Act 9 step)", () => {
  /** The real demo clock on a fixed real time at the design instant, driving the same services. */
  function presenterDemo() {
    const clock = createDemoClock({ designNowIso: DEMO_DESIGN_NOW, realNow: () => Date.parse(DEMO_DESIGN_NOW), storage: memoryStore() });
    return { clock, svc: createDemoServices({ clock, storage: memoryStore() }) };
  }
  it("changes nothing before Ramadan is approved", async () => {
    const { clock, svc } = presenterDemo();
    const before = svc.debugWorld().activity.length;
    expect((await fastForwardIntoAct9(svc, clock)).kind).toBe("not_approved");
    expect(clock.fastForwardMs()).toBe(0);
    expect(svc.debugWorld().activity).toHaveLength(before);
  });
  it("moves the clock into the window and writes the simulated field activity once", async () => {
    const { clock, svc } = presenterDemo();
    await ramadanScheduled(svc);
    const steps: number[] = [];
    const outcome = await fastForwardIntoAct9(svc, clock, (done) => steps.push(done));
    expect(outcome).toMatchObject({ kind: "ran", target: TARGET, result: { photos: 12, visitsPlanned: 14, visitsCompleted: 12, advanced: true } });
    expect(toDubaiIso(clock.now())).toBe(TARGET);
    expect(steps.at(-1)).toBe(39);
    expect(integrityErrors(svc.debugWorld())).toEqual([]);
    // A second press (the card after the guide, or Previous then Next) writes nothing and keeps the clock.
    const again = await fastForwardIntoAct9(svc, clock);
    expect(again.kind).toBe("done");
    expect(toDubaiIso(clock.now())).toBe(TARGET);
  });
  it("resets a leftover fast-forward before landing on the target, but never moves back on the target day", () => {
    const { clock } = presenterDemo();
    clock.fastForward(3 * 86_400_000);
    moveClockTo(clock, TARGET);
    expect(toDubaiIso(clock.now())).toBe(TARGET);
    clock.fastForward(60 * 60_000);
    moveClockTo(clock, TARGET);
    expect(toDubaiIso(clock.now())).toBe("2027-03-04T11:40:00+04:00");
  });
});
