// The Phase 3 agent moves on the trade activity (checklist T3.4-08; D29, D55): the Settler completes finance review
// within its limits (it clears, it never posts) and completes ERP when the simulated references return; the Exception
// Queue Worker re-checks a finance rework arm before it returns. Through the demo services on the seed world.
import { describe, expect, it } from "vitest";
import type { Actor, TradeActivity } from "@/domain/types";
import { integrityErrors } from "@/seed/integrity";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { demoFactory } from "@/services/factories";
import { recheckRework, runAgent, runSettlerOn } from "./runtime";
import { toAgentRun } from "./toAgentRun";

const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const clock = { now: () => Date.parse(DEMO_DESIGN_NOW) };
const stage = async (svc: ReturnType<ReturnType<typeof demoFactory>["make"]>, id: string) => ((await svc.tradeActivities.get(id)) as TradeActivity).tradeActivity.stageCode;

async function linked0144() {
  const svc = demoFactory().make();
  await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
  await svc.claims.linkDeduction("DF-CLM-0614", { by: mariam, activityId: "PRM-2026-0144" });
  return svc;
}

describe("Straight-Through Settler · finance review and the ERP watch", () => {
  it("completes 0144's finance review with Send to posting (65,100 cleared), parks the round, and stops at posting approval", async () => {
    const svc = await linked0144();
    const r = await runSettlerOn("PRM-2026-0144", svc, clock);
    expect(r.status).toBe("ran");
    expect(r.summary).toBe("Checked 0 undecided lines: completed finance review of 1 activity, AED 65,100 cleared for posting. 1 run logged.");
    expect(await stage(svc, "PRM-2026-0144")).toBe("ACT.POST_APPR");
    const run = r.logged[0];
    expect(run).toMatchObject({ agent: "straight_through_settler", outcome: "done", recordsTouched: [{ kind: "promotion", id: "PRM-2026-0144" }] });
    expect(run.actions[2]).toBe("Posting approval stays with Commercial Finance (D29): the Settler never approves or posts");
    // Running again finds nothing at finance review: no second run, no second park.
    const again = await runSettlerOn("PRM-2026-0144", svc, clock);
    expect(again.logged).toEqual([]);
    expect(integrityErrors(svc.debugWorld())).toEqual([]);
  });

  it("leaves 0145 (0.80 confidence, an open dispute) with the Claims Analyst and logs nothing", async () => {
    const svc = demoFactory().make();
    const r = await runSettlerOn("PRM-2026-0145", svc, clock);
    expect(r.logged).toEqual([]);
    expect(await stage(svc, "PRM-2026-0145")).toBe("ACT.FIN");
  });

  it("never approves posting; once Commercial Finance posts, its watch completes ERP (Simulated ERP) and the run is logged once", async () => {
    const svc = await linked0144();
    await runSettlerOn("PRM-2026-0144", svc, clock);
    // At posting approval the Settler does nothing.
    const atApproval = await runSettlerOn("PRM-2026-0144", svc, clock);
    expect(atApproval.logged).toEqual([]);
    expect(await stage(svc, "PRM-2026-0144")).toBe("ACT.POST_APPR");
    await svc.tradeActivities.approvePosting("PRM-2026-0144", { by: { kind: "human", personId: "ps-arjun" } });
    expect(await stage(svc, "PRM-2026-0144")).toBe("ACT.ERP");
    const watch = await runSettlerOn("PRM-2026-0144", svc, clock);
    expect(watch.summary).toContain("completed ERP posting on 1 activity (Simulated ERP)");
    // Orchardline co-funds 100% with a workspace: principal acceptance runs next.
    expect(await stage(svc, "PRM-2026-0144")).toBe("ACT.P_ACCEPT");
    expect(watch.logged[0].note).toMatch(/^The simulated ERP references for Bars Back to School came back: CN-2026-\d{4} · SIM-DN-/);
  });

  it("the full Settler sweep includes both moves; switched off, nothing runs", async () => {
    const svc = await linked0144();
    const policies = await svc.agents.policies();
    const settler = policies.find((p) => p.agent === "straight_through_settler");
    if (settler === undefined) throw new Error("no settler policy");
    await svc.agents.updatePolicy(settler.id, { byPersonId: "ps-leena", enabled: false });
    expect((await runSettlerOn("PRM-2026-0144", svc, clock)).status).toBe("off");
    await svc.agents.updatePolicy(settler.id, { byPersonId: "ps-leena", enabled: true });
    const r = await runAgent("straight_through_settler", svc, clock);
    expect(r.summary).toContain("completed finance review of 1 activity, AED 65,100 cleared for posting");
    expect(await stage(svc, "PRM-2026-0144")).toBe("ACT.POST_APPR");
  });
});

describe("Exception Queue Worker · the re-check before a rework arm returns", () => {
  it("keeps Summer Chill's proof rework while DSP-2026-031 is open, then clears it once resolved (two runs, each once)", async () => {
    const svc = demoFactory().make();
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
    await svc.tradeActivities.financeDecide("PRM-2026-0142", { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet." });
    const held = await recheckRework("PRM-2026-0142", svc, clock);
    expect(held.decisions.map((d) => [d.arm, d.ready])).toEqual([["ACT.FIN_PROOF", false]]);
    expect(held.report.logged[0]).toMatchObject({ agent: "exception_worker", outcome: "escalated", escalatedTo: "trade" });
    expect((await recheckRework("PRM-2026-0142", svc, clock)).report.logged).toEqual([]);
    await svc.disputes.resolve("DSP-2026-031", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
    const ok = await recheckRework("PRM-2026-0142", svc, clock);
    expect(ok.decisions[0]).toMatchObject({ ready: true, outcome: "done" });
    expect(ok.report.logged[0].actions[1]).toBe("Cleared it to return to finance review");
  });
});

describe("toAgentRun · Phase 3 moves", () => {
  it("keys a finance-review completion on the activity and the amount, with no undo (posting stays human)", () => {
    const run = toAgentRun(
      { agent: "straight_through_settler", move: "finance_review", activityId: "PRM-2026-0144", verdict: { mayComplete: true, decision: ["send_to_posting"], reasons: ["2 lines cleared for posting (AED 65,100)."] }, amount: 65_100, stage: "Posting approval", policyApplied: { minConfidence: 0.9, valueLimit: 150_000 }, asPerson: "Mariam Saleh" },
      { at: DEMO_DESIGN_NOW, trigger: { kind: "manual", event: "desk.ask_settler" }, names: { "PRM-2026-0144": "Bars Back to School" } }
    );
    expect(run.idempotencyKey).toMatch(/^straight_through_settler:PRM-2026-0144:finance_review:/);
    expect(run.undo).toBeNull();
    expect(run.actions[0]).toBe("Completed finance review of Bars Back to School with Send to posting, in Mariam Saleh's session (M1, one-account demo)");
  });
});
