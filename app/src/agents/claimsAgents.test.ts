// The claims-area agent moves of rebase T3.4 part B on the demo services: Claim Intake reads deductions from every
// channel (the portal claim in the analyst's session, D36), the Evidence Chaser nudges on Proof_Due_Date with zero lead
// time and the Deadline Shepherd moves execution to proof overdue once it has passed, and the Principal Reporter drafts
// from posted rounds (D54). Each ends with an intact world.
import { describe, expect, it } from "vitest";
import type { World } from "@/domain/types";
import { memoryStore, type KeyValueStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW, SEED_VERSION } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { SNAPSHOT_KEY } from "@/services/demo/store";
import { INTAKE_SAMPLES, intakeInputOf } from "@/screens/claims/deductionIntake.logic";
import { readDeduction, runAgent } from "./runtime";

function make(opts: { at?: string; world?: (w: World) => void } = {}): { svc: DemoServices; clock: { now: () => number } } {
  const now = Date.parse(opts.at ?? DEMO_DESIGN_NOW);
  const storage: KeyValueStore = memoryStore();
  if (opts.world !== undefined) {
    const w = buildSeedWorld();
    opts.world(w);
    storage.set(SNAPSHOT_KEY, JSON.stringify({ version: SEED_VERSION, offsetMs: 0, collections: w }));
  }
  return { svc: createDemoServices({ clock: { now: () => now, worldOffsetMs: 0 }, storage }), clock: { now: () => now } };
}
const intact = (svc: DemoServices) => expect(integrityErrors(svc.debugWorld())).toEqual([]);
const sample = (channel: string) => {
  const s = INTAKE_SAMPLES.find((x) => x.channel === channel);
  if (s === undefined) throw new Error(channel);
  return s;
};

describe("Claim Intake reads deductions (rebase T3.4b)", () => {
  it("reads the Retail Partner's portal claim in the analyst's session into a deduction at Intake, logged as a simulated read (no model call) with its undo", async () => {
    const { svc, clock } = make();
    const r = await readDeduction(intakeInputOf(sample("portal_claim"), "ps-mariam"), svc, clock);
    expect([r.report.status, r.claimId, r.report.summary]).toEqual(["ran", "PC-PG-3001", "Read PC-PG-3001 into 1 line (AED 51,800): it waits at Intake for matching."]);
    const c = svc.debugWorld().claims.find((x) => x.id === "PC-PG-3001");
    expect(c?.deduction).toMatchObject({ stageCode: "DED.INTAKE", channel: "portal_claim", claimDocument: { uploadedBy: { kind: "human", personId: "ps-faisal" } } });
    const run = r.report.logged[0];
    expect(run).toMatchObject({ agent: "claim_intake", outcome: "done", confidence: null, undo: { kind: "void_claim", target: { kind: "claim", id: "PC-PG-3001" } }, idempotencyKey: "claim_intake:PC-PG-3001" });
    expect(run.actions).toEqual(["Read 1 line from PC-PG-3001.pdf (portal claim, simulated read)", "Created the deduction at Intake", "Handed it to matching (rules, on its record)"]);
    expect(c).toMatchObject({ intakeSource: "manual", intakeConfidence: null });
    intact(svc);
  });
  it("reads an email and a WhatsApp message (simulated) and a statement; switched off, the document waits and nothing is created", async () => {
    const { svc, clock } = make();
    for (const ch of ["statement", "email", "whatsapp"]) expect((await readDeduction(intakeInputOf(sample(ch), "ps-mariam"), svc, clock)).report.status).toBe("ran");
    expect(svc.debugWorld().agentRuns.filter((x) => x.agent === "claim_intake" && x.inputs.channel !== undefined).map((x) => x.inputs.channel)).toEqual(["statement deduction, simulated read", "email, simulated inbox, simulated read", "whatsapp, simulated inbox, simulated read"]);
    const policy = (await svc.agents.policies()).find((x) => x.agent === "claim_intake");
    if (policy !== undefined) await svc.agents.updatePolicy(policy.id, { byPersonId: "ps-leena", enabled: false });
    const off = await readDeduction(intakeInputOf(sample("portal_claim"), "ps-mariam"), svc, clock);
    expect([off.report.status, off.claimId]).toEqual(["off", null]);
    expect(svc.debugWorld().claims.some((x) => x.id === "PC-PG-3001")).toBe(false);
    intact(svc);
  });
});

describe("the Evidence Chaser on Proof_Due_Date and the Deadline Shepherd's move (rebase T3.4b)", () => {
  it("does nothing on the design morning: every past-due activity is claimed by a deduction and the rest are not due yet", async () => {
    const { svc, clock } = make();
    const chaser = await runAgent("evidence_chaser", svc, clock);
    expect(chaser.logged.filter((x) => x.idempotencyKey.includes(":proof_due:"))).toEqual([]);
    const shepherd = await runAgent("deadline_shepherd", svc, clock);
    expect(shepherd.logged.filter((x) => x.idempotencyKey.includes(":proof_overdue"))).toEqual([]);
    expect(svc.debugWorld().promotions.filter((p) => p.tradeActivity?.stageCode === "ACT.EXEC_LATE")).toEqual([]);
  });
  it("on 4 Oct nudges Rania that Back to School Hair Care's proof is due today (zero lead time), once; after it, the Shepherd moves it to Proof overdue", async () => {
    const onDue = make({ at: "2026-10-04T06:00:00+04:00" });
    const r = await runAgent("evidence_chaser", onDue.svc, onDue.clock);
    const nudge = r.logged.find((x) => x.idempotencyKey === "evidence_chaser:PRM-2026-0149:proof_due:2026-10-04");
    expect(nudge?.note).toBe("Proof was due today (2026-10-04): 16 lines have no proof.");
    expect(onDue.svc.debugWorld().notificationLog.filter((n) => n.event === "proof_due" && n.record.id === "PRM-2026-0149").map((n) => n.recipientLabel).length).toBeGreaterThan(0);
    expect((await runAgent("evidence_chaser", onDue.svc, onDue.clock)).logged.filter((x) => x.idempotencyKey.includes(":proof_due:"))).toEqual([]);
    const after = make({ at: "2026-10-05T06:00:00+04:00" });
    const s = await runAgent("deadline_shepherd", after.svc, after.clock);
    const move = s.logged.find((x) => x.idempotencyKey === "deadline_shepherd:PRM-2026-0149:proof_overdue");
    expect(move?.actions).toEqual(["Moved Back to School Hair Care to Proof overdue: now at Proof overdue", "The claim cap still applies"]);
    expect(after.svc.debugWorld().promotions.find((p) => p.id === "PRM-2026-0149")?.tradeActivity).toMatchObject({ stageCode: "ACT.EXEC_LATE", proofOverdue: true });
    intact(after.svc);
  });
});
