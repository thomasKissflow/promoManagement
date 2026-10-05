// The Exception Queue Worker's re-check before a finance rework arm returns (checklist T3.4-08), on Summer Chill's Act 2–3.
import { describe, expect, it } from "vitest";
import type { Actor, TradeActivity, World } from "@/domain/types";
import { demoFactory } from "@/services/factories";
import { defaultAgentPolicy } from "./policy";
import { reworkRecheck } from "./reworkRecheck";

const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const act = (w: World, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;
const policy = { ...defaultAgentPolicy("exception_worker") };

async function atProofRework() {
  const svc = demoFactory().make();
  await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
  await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } });
  await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
  await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
  await svc.tradeActivities.financeDecide("PRM-2026-0142", { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet; the rest is cleared." });
  return svc;
}

describe("reworkRecheck · the proof arm", () => {
  it("holds Summer Chill while DSP-2026-031 (36,000, three stores) is open, then lets it return once resolved", async () => {
    const svc = await atProofRework();
    let w = svc.debugWorld();
    expect(act(w, "PRM-2026-0142").tradeActivity.stageCode).toBe("ACT.FIN_PROOF");
    const held = reworkRecheck(w, act(w, "PRM-2026-0142"), "ACT.FIN_PROOF", policy);
    expect(held).toMatchObject({ ready: false, outcome: "escalated", escalatedTo: "trade", checked: 6 });
    // Six lines: DN-PG-2244-L1 (Round 1, pre-rebase) and the five of DN-PG-2291.
    expect(held.issues).toEqual(["DSP-2026-031: the missing-evidence dispute on DN-PG-2291-L4 (AED 36,000) is still open."]);
    await svc.disputes.resolve("DSP-2026-031", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
    w = svc.debugWorld();
    const ok = reworkRecheck(w, act(w, "PRM-2026-0142"), "ACT.FIN_PROOF", policy);
    expect(ok).toMatchObject({ ready: true, outcome: "done", issues: [], escalatedTo: null });
    expect(ok.reasons[0]).toBe("Re-checked the proof on Summer Chill: nothing is still open, so it may return to finance review.");
  });

  it("switched off, it decides nothing", async () => {
    const svc = await atProofRework();
    const w = svc.debugWorld();
    expect(reworkRecheck(w, act(w, "PRM-2026-0142"), "ACT.FIN_PROOF", { ...policy, enabled: false })).toMatchObject({ outcome: "skipped", ready: true, issues: [] });
  });
});

describe("reworkRecheck · the master data arm", () => {
  it("re-runs the bounce checks: 0145's blocking flags are what keeps it", () => {
    const w = demoFactory().make().debugWorld();
    const d = reworkRecheck(w, act(w, "PRM-2026-0145"), "ACT.FIN_MD", policy);
    expect(d.ready).toBe(d.issues.length === 0);
    expect(d.outcome).toBe(d.ready ? "done" : "escalated");
  });
});
