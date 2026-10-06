// Each agent's apply path against the seed world, through createDemoServices on a memory store: the decisions land as
// service writes and Agent Runs, a second run logs nothing new, the kill switch and the value limits hold, and every
// test ends with an intact world (integrityErrors empty).
import { describe, expect, it } from "vitest";
import type { World } from "@/domain/types";
import { memoryStore, type KeyValueStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW, SEED_VERSION } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { buildSeedWorld } from "@/seed/world";
import type { IngestInput, Services } from "@/services/contracts";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { SNAPSHOT_KEY } from "@/services/demo/store";
import { intakeDocument, replanSlot, runAgent, runDueAgents } from "./runtime";

const LINE = "DF-CLM-0615-L1";

function make(opts: { at?: string; world?: (w: World) => void } = {}): { svc: DemoServices; clock: { now: () => number } } {
  const now = Date.parse(opts.at ?? DEMO_DESIGN_NOW);
  const storage: KeyValueStore = memoryStore();
  if (opts.world !== undefined) {
    const w = buildSeedWorld();
    opts.world(w);
    expect(integrityErrors(w)).toEqual([]);
    storage.set(SNAPSHOT_KEY, JSON.stringify({ version: SEED_VERSION, offsetMs: 0, collections: w }));
  }
  return { svc: createDemoServices({ clock: { now: () => now, worldOffsetMs: 0 }, storage }), clock: { now: () => now } };
}

function intact(svc: DemoServices): void {
  expect(integrityErrors(svc.debugWorld())).toEqual([]);
}

/**
 * DF-CLM-0615 as it arrived overnight, read but not yet decided: the Settler's legacy settlement, its credit note, its
 * run and the line decision of record are taken out (and every reference to them), so the Straight-Through Settler has a
 * clean price-off line to clear for posting.
 */
function unsettled(w: World): void {
  const stl = w.settlements.filter((s) => s.claimId === "DF-CLM-0615");
  const gone = new Set([...stl.map((s) => s.id), ...stl.map((s) => s.creditNoteId), "AR-SET-DF-CLM-0615"]);
  w.settlements = w.settlements.filter((s) => !gone.has(s.id));
  w.creditNotes = w.creditNotes.filter((c) => !gone.has(c.id));
  w.agentRuns = w.agentRuns.filter((r) => !gone.has(r.id));
  w.activity = w.activity.filter((a) => !gone.has(a.recordRef.id));
  w.matchResults = w.matchResults.map((m) => (m.agentRunId !== null && gone.has(m.agentRunId) ? { ...m, agentRunId: null, agentDecision: null } : m));
  for (const l of w.claimLines.filter((x) => x.claimId === "DF-CLM-0615")) {
    l.acceptedAmount = 0;
    if (l.match !== undefined) l.match = { ...l.match, decidedBy: null, decidedAt: null };
  }
  for (const c of w.claims.filter((x) => x.id === "DF-CLM-0615")) c.status = "open";
}

const line = (svc: DemoServices, id = LINE) => svc.debugWorld().claimLines.find((l) => l.id === id);
const settledOn = (svc: DemoServices, id = LINE) => svc.debugWorld().settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => a.lineId === id);

describe("the runtime on the seed world as it stands", () => {
  it("does nothing new with money: both undecided lines are already with the Claims Analyst from overnight", async () => {
    const { svc, clock } = make();
    const before = svc.debugWorld().settlements.length;
    const settler = await runAgent("straight_through_settler", svc, clock);
    const worker = await runAgent("exception_worker", svc, clock);
    expect([settler.status, settler.checked, settler.logged.length, settler.summary]).toEqual(["ran", 2, 0, "Checked 2 undecided lines; 2 are already with the Claims Analyst. Nothing new to log."]);
    expect([worker.status, worker.checked, worker.logged.length]).toEqual(["ran", 2, 0]);
    expect(svc.debugWorld().settlements).toHaveLength(before);
    intact(svc);
  });
  it("runs every agent once, in order, then logs nothing new on a second pass (idempotent)", async () => {
    const { svc, clock } = make();
    const first = await runDueAgents(svc, clock);
    expect(first.map((r) => [r.agent, r.status, r.logged.length])).toEqual([
      ["claim_intake", "ran", 0],
      ["straight_through_settler", "ran", 0],
      ["exception_worker", "ran", 0],
      // Ended activities with a posted round and no pack: 0137 and 0145 (rebase T3.4b, posted posting sets).
      ["principal_reporter", "ran", 2],
      ["next_cycle_planner", "ran", 3],
      ["budget_guardian", "ran", 1],
      ["evidence_chaser", "ran", 1],
      // The readiness list on Autumn Crisps Display, and Winter Hair Rituals moved into level 2's overdue step (rebase T2.4).
      ["deadline_shepherd", "ran", 2]
    ]);
    const runs = svc.debugWorld().agentRuns.length;
    const second = await runDueAgents(svc, clock);
    expect(second.flatMap((r) => r.logged)).toEqual([]);
    expect(svc.debugWorld().agentRuns).toHaveLength(runs);
    intact(svc);
  });
});

describe("Straight-Through Settler (Rules): clears lines for posting, never settles or posts (D29, D55)", () => {
  it("clears a clean line through the services: the line decision of record, no settlement or credit note, a run it can undo by reopening the line", async () => {
    const { svc, clock } = make({ world: unsettled });
    const settlements = svc.debugWorld().settlements.length;
    const creditNotes = svc.debugWorld().creditNotes.length;
    const r = await runAgent("straight_through_settler", svc, clock);
    expect(r.summary).toBe("Checked 3 undecided lines: cleared 1 line for posting (AED 40,800); 2 are already with the Claims Analyst. 1 run logged.");
    const [run] = r.logged;
    expect(run).toMatchObject({ agent: "straight_through_settler", outcome: "done", confidence: 1, escalatedTo: null, policyApplied: { minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true }, note: "Confidence 1.00, evidence complete, AED 40,800 within the AED 150,000 limit.", undo: { kind: "reopen_line", target: { kind: "claimLine", id: LINE } }, recordsTouched: [{ kind: "claimLine", id: LINE }] });
    expect(run.actions).toEqual(["Cleared AED 40,800 on DF-CLM-0615-L1 for posting (the line decision of record)", "Left posting to finance review and Commercial Finance's posting approval (D29)"]);
    expect(line(svc)).toMatchObject({ acceptedAmount: 40_800, match: { decidedBy: { kind: "agent", agent: "straight_through_settler" }, decidedAt: DEMO_DESIGN_NOW } });
    // D29: nothing settled, no credit note, nothing queued for the ERP.
    expect([svc.debugWorld().settlements.length, svc.debugWorld().creditNotes.length, settledOn(svc)]).toEqual([settlements, creditNotes, []]);
    // The claim record reads the newest match result: the line's stored decision names this run.
    const mr = svc.debugWorld().matchResults.filter((m) => m.claimLineId === LINE).sort((a, b) => b.matchedAt.localeCompare(a.matchedAt) || b.id.localeCompare(a.id))[0];
    expect(mr).toMatchObject({ agentDecision: "straight_through", agentRunId: run.id });
    // Undo reopens the line (undecided, no decision of record); the run is marked undone, nothing is deleted.
    await svc.agents.undo(run.id, { byPersonId: "ps-mariam" });
    expect(line(svc)).toMatchObject({ acceptedAmount: 0, match: { decidedBy: null, decidedAt: null } });
    expect(svc.debugWorld().agentRuns.find((x) => x.id === run.id)?.undoneAt).not.toBeNull();
    // Undo sticks: the next Settler run (Run now, Run all, catch-up) leaves the reopened line with the analyst.
    const again = await runAgent("straight_through_settler", svc, clock);
    expect(again.logged).toEqual([]);
    expect(again.summary).toMatch(/1 was reopened by a person and stays with them/);
    expect([line(svc)?.acceptedAmount, settledOn(svc)]).toEqual([0, []]);
    intact(svc);
  });
  it("undo of a seeded overnight clearing sticks too: AR-SET-DF-CLM-0615 undone, the next run clears nothing (ui-1)", async () => {
    const { svc, clock } = make();
    const seeded = svc.debugWorld().agentRuns.find((x) => x.id === "AR-SET-DF-CLM-0615");
    expect(seeded?.undo?.kind).toBe("reopen_line");
    await svc.agents.undo("AR-SET-DF-CLM-0615", { byPersonId: "ps-mariam" });
    expect(line(svc)?.acceptedAmount).toBe(0);
    const r = await runAgent("straight_through_settler", svc, clock);
    expect(r.logged.filter((x) => x.recordsTouched.some((t) => t.id === LINE))).toEqual([]);
    expect(line(svc)?.acceptedAmount).toBe(0);
    intact(svc);
  });
  it("escalates a line already claimed through execution (logic-03): the spine anomalies block the line sweep", async () => {
    const { svc, clock } = make({ world: unsettled });
    // Reopen DF-CLM-0612-L1 is not needed: DF-CLM-0615-L1 is the undecided clean line; its activity gets an execution claim on another line.
    await svc.tradeActivities.submitProof("PRM-2026-0147", { byPersonId: "ps-omar", lines: [{ lineId: "PRM-2026-0147-L2", claimAmountGross: 7_000, customerInvoiceNo: "INV-OTHER-2" }] });
    const r = await runAgent("straight_through_settler", svc, clock);
    expect(r.logged.map((x) => [x.outcome, x.recordsTouched[0]?.id])).toEqual([["escalated", LINE]]);
    expect(r.logged[0].note).toMatch(/already claimed through execution/);
    expect(line(svc)?.acceptedAmount).toBe(0);
    intact(svc);
  });
  it("escalates above its value limit and settles nothing", async () => {
    const { svc, clock } = make({ world: unsettled });
    await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { valueLimit: 30_000 } });
    const r = await runAgent("straight_through_settler", svc, clock);
    expect(r.logged).toHaveLength(1);
    expect(r.logged[0]).toMatchObject({ outcome: "escalated", escalatedTo: "claims", undo: null, note: "AED 40,800 is above the AED 30,000 limit.", policyApplied: { valueLimit: 30_000 } });
    expect([line(svc)?.acceptedAmount, settledOn(svc)]).toEqual([0, []]);
    // The same escalation is not logged twice.
    expect((await runAgent("straight_through_settler", svc, clock)).logged).toEqual([]);
    intact(svc);
  });
  it("runs nothing and logs nothing when switched off (the kill switch)", async () => {
    const { svc, clock } = make({ world: unsettled });
    await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", enabled: false });
    const runs = svc.debugWorld().agentRuns.length;
    const r = await runAgent("straight_through_settler", svc, clock);
    expect([r.status, r.logged, r.summary]).toEqual(["off", [], "Straight-Through Settler is switched off in the Agent console, so nothing ran."]);
    expect([svc.debugWorld().agentRuns.length, line(svc)?.acceptedAmount]).toEqual([runs, 0]);
    intact(svc);
  });
  it("never calls the legacy settlement path: a services set that refuses every settlement still clears the line (D29)", async () => {
    const { svc, clock } = make({ world: unsettled });
    const noSettling: Services = { ...svc, settlements: { ...svc.settlements, approve: async () => { throw new Error("The Settler must not settle."); } } };
    const r = await runAgent("straight_through_settler", noSettling, clock);
    expect([r.status, r.logged.length, line(svc)?.acceptedAmount, settledOn(svc)]).toEqual(["ran", 1, 40_800, []]);
    expect((await runAgent("straight_through_settler", noSettling, clock)).logged).toEqual([]);
    intact(svc);
  });
  it("never clears a line on a void claim", async () => {
    const { svc, clock } = make({ world: (w) => (unsettled(w), (w.claims.find((c) => c.id === "DF-CLM-0615") ?? { status: "" }).status = "void") });
    const r = await runAgent("straight_through_settler", svc, clock);
    expect([r.checked, r.logged, settledOn(svc)]).toEqual([2, [], []]);
    intact(svc);
  });
});

describe("Exception Queue Worker (Rules + AI explanation): resolves, then hands off to the Settler in the same run (I-2)", () => {
  const overBy2_5 = (w: World) => {
    unsettled(w);
    const l = w.claimLines.find((x) => x.id === LINE);
    if (l !== undefined) l.claimedAmount = 41_820;
    const c = w.claims.find((x) => x.id === "DF-CLM-0615");
    if (c !== undefined) c.documentTotal = 41_820;
    // The statement says the same (else Σ matched would exceed it: over_claim_on_deduction blocks the Settler).
    if (c?.deduction !== undefined) c.deduction.statementAmount = 41_820;
  };
  it("resolves a line 2.5% over within the widened tolerance, and the Settler clears it for posting", async () => {
    const { svc, clock } = make({ world: overBy2_5 });
    const r = await runAgent("exception_worker", svc, clock);
    const [worker, settler] = r.logged;
    expect(worker).toMatchObject({ agent: "exception_worker", outcome: "done", confidence: 1, undo: null, note: "AED 1,020 over is within the widened 3% tolerance." });
    expect(worker.actions).toEqual(["Resolved within the widened tolerance", "Handed to the Straight-Through Settler, which cleared AED 41,820 for posting"]);
    expect(settler).toMatchObject({ agent: "straight_through_settler", outcome: "done", trigger: { kind: "event", event: "exception.resolved" }, undo: { kind: "reopen_line" } });
    expect([line(svc)?.acceptedAmount, settledOn(svc)]).toEqual([41_820, []]);
    expect((await runAgent("exception_worker", svc, clock)).logged).toEqual([]);
    intact(svc);
  });
  it("leaves the value limit to the Settler: resolved, then escalated, nothing settled", async () => {
    const { svc, clock } = make({ world: overBy2_5 });
    await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { valueLimit: 40_000 } });
    const r = await runAgent("exception_worker", svc, clock);
    expect(r.logged.map((x) => [x.agent, x.outcome])).toEqual([["exception_worker", "done"], ["straight_through_settler", "escalated"]]);
    expect(r.logged[1].note).toBe("AED 41,820 is above the AED 40,000 limit.");
    expect(settledOn(svc)).toEqual([]);
    intact(svc);
  });
  it("hands nothing over while the Settler is switched off", async () => {
    const { svc, clock } = make({ world: overBy2_5 });
    await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", enabled: false });
    const r = await runAgent("exception_worker", svc, clock);
    expect(r.logged.map((x) => x.agent)).toEqual(["exception_worker"]);
    expect(r.logged[0].actions[1]).toBe("The Straight-Through Settler is switched off, so the line stays with the Claims Analyst");
    expect(settledOn(svc)).toEqual([]);
    intact(svc);
  });
});

describe("Claim Intake (AI + rules): the event path", () => {
  const doc = (patch: Partial<IngestInput> = {}): IngestInput => ({
    documentNumber: "DF-CLM-0630", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "email_inbox", sourceDocumentName: "DF-CLM-0630.xlsx",
    documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai",
    lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0630-1", periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }],
    ...patch
  });
  it("creates the claim, logs a run it can void, and starts matching on the new line", async () => {
    const { svc, clock } = make();
    const [intake, settler, worker] = await intakeDocument(doc(), svc, clock);
    expect(intake.logged[0]).toMatchObject({ agent: "claim_intake", outcome: "done", confidence: 0.97, undo: { kind: "void_claim", target: { kind: "claim", id: "DF-CLM-0630" } }, note: "Read 1 line; the totals agree." });
    expect([settler.agent, worker.agent]).toEqual(["straight_through_settler", "exception_worker"]);
    // Not in the plan: the Settler escalates it to the Claims Analyst; nothing is settled.
    expect(settler.logged.map((x) => x.outcome)).toEqual(["escalated"]);
    expect(settledOn(svc, "DF-CLM-0630-L1")).toEqual([]);
    await svc.agents.undo(intake.logged[0].id, { byPersonId: "ps-mariam" });
    expect((await svc.claims.get("DF-CLM-0630"))?.status).toBe("void");
    intact(svc);
  });
  it("escalates a low-confidence read or an unknown promotion: the claim is created unmatched for the Claims Analyst (M19)", async () => {
    const { svc, clock } = make();
    const reports = await intakeDocument(doc({ intakeConfidence: 0.7, promotionId: null }), svc, clock);
    expect(reports).toHaveLength(1);
    expect(reports[0].logged[0]).toMatchObject({ outcome: "escalated", escalatedTo: "claims", confidence: 0.7, actions: ["Read 1 line from DF-CLM-0630.xlsx", "Created the claim without matching", "Escalated to the Claims Analyst"] });
    expect(reports[0].logged[0].note).toBe("Extraction confidence 0.70 is below 0.85. No promotion could be identified from the reference and period.");
    expect((await svc.claims.get("DF-CLM-0630"))?.status).toBe("open");
    intact(svc);
  });
  it("creates nothing while switched off", async () => {
    const { svc, clock } = make();
    await svc.agents.updatePolicy("ap-claim-intake", { byPersonId: "ps-leena", enabled: false });
    expect((await intakeDocument(doc(), svc, clock))[0].status).toBe("off");
    expect(await svc.claims.get("DF-CLM-0630")).toBeNull();
    intact(svc);
  });
});

describe("Principal Reporter (AI + rules): drafts, never submits", () => {
  // Rebase T3.4b: candidates are ended activities with a posted round (posting sets, D54), not legacy settlements. 0144 and
  // 0147's overnight sets were reversed before posting (S3), so they wait for their own posting round; 0137 and 0145 have
  // pre-rebase rounds posted and no pack.
  it("drafts a pack for each ended activity with a posted round and no pack; Undo discards it and the next run drafts again", async () => {
    const { svc, clock } = make();
    const r = await runAgent("principal_reporter", svc, clock);
    expect(r.summary).toBe("Checked 2 ended activities with a posted round: drafted 2 claim packs. 2 runs logged.");
    const packs = svc.debugWorld().claimPacks.filter((p) => r.logged.some((x) => x.undo?.target.id === p.id));
    expect(packs.map((p) => [p.promotionIds[0], p.status, p.amount, p.draftedBy.kind])).toEqual([
      ["PRM-2026-0137", "draft", null, "agent"],
      ["PRM-2026-0145", "draft", null, "agent"]
    ]);
    expect(r.logged[0]).toMatchObject({ outcome: "done", escalatedTo: "claims", confidence: null, note: "Summer Bars Sampling has ended with AED 109,550 posted in 2 rounds. Evidence covers 100% of the posted spend, inside the 90% policy." });
    expect(r.logged[0].actions).toContain("Narrative: written by the model when the pack is opened");
    await svc.agents.undo(r.logged[0].id, { byPersonId: "ps-mariam" });
    expect(svc.debugWorld().claimPacks.find((p) => p.id === r.logged[0].undo?.target.id)?.status).toBe("withdrawn");
    const again = await runAgent("principal_reporter", svc, clock);
    expect(again.logged.map((x) => x.inputs.promotionId)).toEqual(["PRM-2026-0137"]);
    intact(svc);
  });
});

describe("Next-Cycle Planner (AI + rules): drafts, never submits", () => {
  it("escalates to Trade Marketing when no approved envelope covers next year's window", async () => {
    const { svc, clock } = make();
    const r = await runAgent("next_cycle_planner", svc, clock);
    expect(r.logged.map((x) => [x.inputs.sourcePromotionId, x.outcome, x.escalatedTo])).toEqual([
      ["PRM-2026-0131", "escalated", "trade"],
      ["PRM-2026-0133", "escalated", "trade"],
      ["PRM-2026-0135", "escalated", "trade"]
    ]);
    expect(r.logged[0].note).toBe("No approved Halden Spring envelope covers next year's window for Spring Water Summer Stack; Trade Marketing plans the next cycle once one is approved.");
    expect(svc.debugWorld().promotions.filter((p) => p.origin === "agent")).toHaveLength(1);
    intact(svc);
  });
  it("drafts the next cycle inside an envelope that covers it, capped at the policy's share, with an Undo", async () => {
    const { svc, clock } = make({ world: (w) => w.supportEnvelopes.filter((e) => e.id === "env-hal-fy27h1").forEach((e) => (e.periodEnd = "2027-12-31T00:00:00+04:00")) });
    const r = await runAgent("next_cycle_planner", svc, clock);
    const done = r.logged.find((x) => x.outcome === "done");
    const draft = svc.debugWorld().promotions.find((p) => p.id === done?.undo?.target.id);
    expect(draft).toMatchObject({ status: "draft", origin: "agent", envelopeId: "env-hal-fy27h1", brandId: "br-halden-spring", start: "2027-06-30T00:00:00+04:00", end: "2027-07-30T00:00:00+04:00" });
    expect(draft?.plannedSpend).toBeLessThanOrEqual(0.3 * 2_400_000);
    expect(done?.actions[2]).toBe(`Created draft ${draft?.id} for Trade Marketing`);
    await svc.agents.undo(done?.id ?? "", { byPersonId: "ps-rania" });
    expect(svc.debugWorld().promotions.find((p) => p.id === draft?.id)?.status).toBe("withdrawn");
    intact(svc);
  });
});

describe("Budget Guardian (Rules + AI explanation): warns, holds, proposes", () => {
  it("warns with a proposal on the sent-back plan, and does not repeat the overnight run on Ramadan Hydration", async () => {
    const { svc, clock } = make();
    const r = await runAgent("budget_guardian", svc, clock);
    expect(r.logged.map((x) => x.inputs.draft)).toEqual(["PRM-2026-0156"]);
    expect(r.logged[0]).toMatchObject({ outcome: "escalated", escalatedTo: "finance", undo: null, actions: ["Warned: envelope at 95% with this draft", "Proposed moving AED 40,000 from PRM-2026-0153-L15"] });
    intact(svc);
  });
  it("reads its warn and hold shares from the one Policy record (M3)", async () => {
    const { svc, clock } = make();
    await svc.agents.updatePolicy("ap-budget-guardian", { byPersonId: "ps-leena", values: { warnPct: 0.96 } });
    const r = await runAgent("budget_guardian", svc, clock);
    expect(r.logged.map((x) => [x.inputs.draft, x.policyApplied.warnPct])).toEqual([["PRM-2027-0007", 0.96]]);
    intact(svc);
  });
  it("holds a draft above the cap, blocks its submission, releases the hold when the plan comes back under", async () => {
    const { svc, clock } = make();
    const rania = { kind: "human" as const, personId: "ps-rania" };
    await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-price-off", skuId: "sku-ob-oh", storeId: null, plannedQty: 200_000, unitRate: 12, targetQty: null, note: null }] }, rania);
    const r = await runAgent("budget_guardian", svc, clock);
    const hold = r.logged.find((x) => x.inputs.draft === "PRM-2026-0172");
    expect(hold).toMatchObject({ outcome: "escalated", escalatedTo: "finance", undo: { kind: "release_hold", target: { kind: "promotion", id: "PRM-2026-0172" } } });
    expect(hold?.actions[0]).toMatch(/^Held the draft: envelope at \d+% with it$/);
    await expect(svc.tradeActivities.submit("PRM-2026-0172", { byPersonId: "ps-rania" })).rejects.toMatchObject({ code: "invalid_state" });
    await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-price-off", skuId: "sku-ob-oh", storeId: null, plannedQty: 10_000, unitRate: 12, targetQty: null, note: null }] }, rania);
    const again = await runAgent("budget_guardian", svc, clock);
    expect(again.logged.find((x) => x.inputs.draft === "PRM-2026-0172")?.actions.at(-1)).toBe("Released the hold: the plan is back under the hold share");
    expect((await svc.promotions.get("PRM-2026-0172"))?.hold).toBeNull();
    intact(svc);
  });
  it("respects a person's release: the same hold is not put back until the plan changes", async () => {
    const { svc, clock } = make();
    await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-price-off", skuId: "sku-ob-oh", storeId: null, plannedQty: 200_000, unitRate: 12, targetQty: null, note: null }] }, { kind: "human", personId: "ps-rania" });
    const hold = (await runAgent("budget_guardian", svc, clock)).logged.find((x) => x.inputs.draft === "PRM-2026-0172");
    await svc.agents.undo(hold?.id ?? "", { byPersonId: "ps-arjun" });
    expect((await runAgent("budget_guardian", svc, clock)).logged).toEqual([]);
    expect((await svc.promotions.get("PRM-2026-0172"))?.hold).toBeNull();
    intact(svc);
  });
});

describe("Evidence Chaser (Rules): nudges and re-plans through the services", () => {
  it("plans a revisit where a visit left no usable photo, names stores, and leaves stores it already nudged this morning", async () => {
    const { svc, clock } = make();
    const r = await runAgent("evidence_chaser", svc, clock);
    expect(r.summary).toBe("Checked 2 activities in market: planned 1 visit. 1 run logged.");
    const [run] = r.logged;
    expect(run).toMatchObject({ agent: "evidence_chaser", outcome: "done", confidence: null, undo: null, note: "Palmgate Deira: The visit is done but its photo is not proof yet." });
    expect(run.actions).toEqual(["Planned a visit to Palmgate Deira for Joel Fernandes: the visit is done but its photo is not proof yet."]);
    const planned = svc.debugWorld().storeVisits.find((v) => v.id === run.recordsTouched[1]?.id);
    expect(planned).toMatchObject({ storeId: "st-pg-deira", status: "scheduled", scheduledFor: "2026-09-25T10:00:00+04:00", merchandiserId: "ps-joel" });
    intact(svc);
  });
  it("pins nudges on the next day's due visits, once a day", async () => {
    const { svc, clock } = make({ at: "2026-09-25T07:00:00+04:00" });
    const r = await runAgent("evidence_chaser", svc, clock);
    const nudged = svc.debugWorld().storeVisits.filter((v) => (v.nudges ?? []).length > 0);
    expect(nudged.map((v) => [v.id, v.nudges?.[0].agent, v.nudges?.[0].text])).toEqual([
      ["VS-2026-0149-mirdif", "evidence_chaser", "Visit due today and no photo yet."],
      ["VS-2026-0151-al-quoz", "evidence_chaser", "Visit due today and no photo yet."],
      ["VS-2026-0151-ras-al-khor", "evidence_chaser", "Visit due today and no photo yet."]
    ]);
    expect(r.logged.flatMap((x) => x.actions).join(" ")).not.toMatch(/st-[a-z]/);
    expect((await runAgent("evidence_chaser", svc, clock)).logged).toEqual([]);
    intact(svc);
  });
  it("re-plans at 10:00 the next morning while the window is open, else later today", () => {
    expect(replanSlot("2026-09-24T14:05:00+04:00", { end: "2026-09-29T00:00:00+04:00" })).toBe("2026-09-25T10:00:00+04:00");
    expect(replanSlot("2026-09-29T14:05:00+04:00", { end: "2026-09-29T00:00:00+04:00" })).toBe("2026-09-29T16:00:00+04:00");
    expect(replanSlot("2026-09-29T23:30:00+04:00", { end: "2026-09-29T00:00:00+04:00" })).toBeNull();
  });
});

describe("Deadline Shepherd (Rules): reminds, then locks", () => {
  it("lists the non-responders by store name while the window is open", async () => {
    const { svc, clock } = make();
    const [run] = (await runAgent("deadline_shepherd", svc, clock)).logged;
    expect(run).toMatchObject({ outcome: "done", note: "5 stores have not confirmed quantities.", actions: ["Listed the non-responders: Palmgate Jumeirah Village Circle, Palmgate Dubai Marina, Palmgate Al Nahda, Palmgate Al Ain, Palmgate Ras Al Khaimah"] });
    intact(svc);
  });
  it("locks at the deadline and escalates the tier A store by name, never by slug", async () => {
    const { svc, clock } = make({ at: "2026-09-27T18:05:00+04:00" });
    const [run] = (await runAgent("deadline_shepherd", svc, clock)).logged;
    expect(run.outcome).toBe("escalated");
    expect(run.actions[0]).toBe("Locked the readiness window");
    expect(run.note).toMatch(/^Window locked\. 5 stores have not confirmed quantities\. Palmgate Dubai Marina is a tier A store\./);
    expect(run.note).not.toMatch(/st-[a-z]/);
    intact(svc);
  });
});

describe("Deadline Shepherd on the new spine (rebase T2.4): the approval SLA and the start-date confirmation", () => {
  it("moves a level past its deadline into the overdue twin in this session, notifies the escalation, and logs it once", async () => {
    const { svc, clock } = make();
    const before = svc.debugWorld().notificationLog.length;
    const report = await runAgent("deadline_shepherd", svc, clock);
    const p = svc.debugWorld().promotions.find((x) => x.id === "PRM-2026-0157");
    expect(p?.tradeActivity?.stageCode).toBe("ACT.L2_OD");
    expect(p?.tradeActivity?.levels[1].slaBreached).toBe(true);
    const run = report.logged.find((x) => x.recordsTouched.some((t) => t.id === "PRM-2026-0157"));
    expect(run).toMatchObject({ agent: "deadline_shepherd", outcome: "done", undo: null });
    expect(run?.actions[0]).toBe("Set SLA_Breached_L2 and submitted Winter Hair Rituals into the overdue step: now at Sales Manager approval overdue");
    expect(run?.note).toMatch(/^Level 2 passed its \d+-day approval deadline/);
    expect(report.summary).toContain("moved 1 overdue approval into the overdue step");
    expect(svc.debugWorld().notificationLog.length).toBeGreaterThan(before);
    expect(svc.debugWorld().activity.find((a) => a.action === "activity.escalated" && a.recordRef.id === "PRM-2026-0157")?.actor).toEqual({ kind: "agent", agent: "deadline_shepherd" });
    expect((await runAgent("deadline_shepherd", svc, clock)).logged.filter((x) => x.recordsTouched.some((t) => t.id === "PRM-2026-0157"))).toEqual([]);
    intact(svc);
  });

  it("leaves a portal activity whose terms are still a draft at Approved on its start date, and says why (regress-01, D115)", async () => {
    const { svc, clock } = make({ at: "2027-04-01T09:00:00+04:00" });
    const report = await runAgent("deadline_shepherd", svc, clock);
    expect(svc.debugWorld().promotions.find((x) => x.id === "PRM-2026-0161")?.tradeActivity?.stageCode).toBe("ACT.APPROVED");
    const run = report.logged.find((x) => x.idempotencyKey === "deadline_shepherd:PRM-2026-0161:start_confirm:refused");
    expect(run?.actions[0]).toContain("trade terms are still a draft: send them at Approved first");
    intact(svc);
  });

  it("confirms an approved activity on its start date for the step's holder: Spring Water Multipack goes on to Palmgate's acceptance", async () => {
    const { svc, clock } = make({ at: "2027-04-01T09:00:00+04:00" });
    // Its terms are sent at Approved first (regress-01, D115): Kissflow takes them at that step only.
    await svc.execution.sendTerms("TT-2026-0161", { kind: "human", personId: "ps-rania" });
    const report = await runAgent("deadline_shepherd", svc, clock);
    const p = svc.debugWorld().promotions.find((x) => x.id === "PRM-2026-0161");
    expect([p?.tradeActivity?.stageCode, p?.tradeActivity?.activityStatus, p?.tradeActivity?.agreementIssued]).toEqual(["ACT.ACCEPT", "confirmed_in_progress", true]);
    const run = report.logged.find((x) => x.idempotencyKey === "deadline_shepherd:PRM-2026-0161:start_confirm");
    expect(run?.actions).toEqual(["Set Activity_Status to Confirmed In Progress and submitted Spring Water Multipack for Rania Aziz: now at Customer acceptance"]);
    expect(svc.debugWorld().activity.find((a) => a.action === "activity.confirmed" && a.recordRef.id === "PRM-2026-0161")?.actor).toEqual({ kind: "agent", agent: "deadline_shepherd" });
    intact(svc);
  });

  it("keeps a customer hold placed at Approved when it confirms on the start date (review finding 4)", async () => {
    const { svc, clock } = make({ at: "2027-04-01T09:00:00+04:00" });
    await svc.tradeActivities.hold("PRM-2026-0161", { byPersonId: "ps-rania", reason: "Palmgate is refitting the aisle" });
    await svc.execution.sendTerms("TT-2026-0161", { kind: "human", personId: "ps-rania" });
    const report = await runAgent("deadline_shepherd", svc, clock);
    const p = svc.debugWorld().promotions.find((x) => x.id === "PRM-2026-0161");
    // Palmgate is a portal customer, so acceptance comes first; the hold rides along and Execution waits behind On hold.
    expect([p?.tradeActivity?.stageCode, p?.tradeActivity?.activityStatus, p?.tradeActivity?.holdReason]).toEqual(["ACT.ACCEPT", "on_hold_by_customer", "Palmgate is refitting the aisle"]);
    const run = report.logged.find((x) => x.idempotencyKey === "deadline_shepherd:PRM-2026-0161:start_confirm");
    expect(run?.actions).toEqual(["Kept the customer's hold and submitted Spring Water Multipack for Rania Aziz: now at Customer acceptance"]);
    intact(svc);
  });

  it("logs a refused start-date confirm and carries on with the rest of the run (review finding 16)", async () => {
    const { svc, clock } = make({
      at: "2027-04-01T09:00:00+04:00",
      world: (w) => {
        const p = w.promotions.find((x) => x.id === "PRM-2026-0161");
        // Principal_Approval_Required switched off in the native form: the routing record no longer holds.
        if (p?.tradeActivity?.routing) p.tradeActivity.routing.principalStep = !p.tradeActivity.routing.principalStep;
      }
    });
    const report = await runAgent("deadline_shepherd", svc, clock);
    expect(svc.debugWorld().promotions.find((x) => x.id === "PRM-2026-0161")?.tradeActivity?.stageCode).toBe("ACT.APPROVED");
    const run = report.logged.find((x) => x.idempotencyKey === "deadline_shepherd:PRM-2026-0161:start_confirm:refused");
    expect(run?.actions[0]).toMatch(/^Could not confirm Spring Water Multipack in this session for Rania Aziz: Spring Water Multipack cannot be confirmed: the routing record does not hold/);
    expect(report.status).not.toBe("failed");
    intact(svc);
  });

  it("does nothing while switched off", async () => {
    const { svc, clock } = make();
    const policy = (await svc.agents.policies()).find((x) => x.agent === "deadline_shepherd");
    if (policy !== undefined) await svc.agents.updatePolicy(policy.id, { byPersonId: "ps-leena", enabled: false });
    expect((await runAgent("deadline_shepherd", svc, clock)).status).toBe("off");
    expect(svc.debugWorld().promotions.find((x) => x.id === "PRM-2026-0157")?.tradeActivity?.stageCode).toBe("ACT.L2");
  });
});
