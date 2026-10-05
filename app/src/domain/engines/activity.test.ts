import { describe, expect, it } from "vitest";
import type { ActivityRouting, ActivityStageCode, PolicyKey, PolicyValues, RoutingSnapshot, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  approvalSla, envelopeWithPlan, isTradeActivity, routeActivity, routingHash, sendBackTargets, stageAfter, verifyActivityRouting, verifyApproval, withRouting
} from "./index";

const NOW = "2026-09-24T09:00:00+04:00";

function activity(w: World, id: string): TradeActivity {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) throw new Error(`no trade activity ${id}`);
  return p;
}
function setPolicy<K extends PolicyKey>(w: World, key: K, value: PolicyValues[K]): void {
  const row = w.policySettings.find((s) => s.key === key);
  if (row === undefined) throw new Error(key);
  row.value = value;
}
/** Ramadan Hydration routed at submit under the active Governed preset, with its envelope use "with this plan" (97%). */
function submitted(w: World = buildSeedWorld()) {
  const rh = activity(w, "PRM-2027-0007");
  const utilisationPct = envelopeWithPlan(rh, w.supportEnvelopes, w).utilisationWithPreview * 100;
  const outcome = routeActivity(rh, w, NOW, { trigger: "submit", utilisationPct });
  rh.tradeActivity = { ...withRouting(rh.tradeActivity, outcome), stageCode: outcome.nextStage ?? "ACT.REQ", stageEnteredAt: NOW };
  return { w, rh, outcome };
}
const at = (rh: TradeActivity, stageCode: ActivityStageCode): TradeActivity => ({ ...rh, tradeActivity: { ...rh.tradeActivity, stageCode } });

describe("routing at submit (Act 7: the right keys, the right people)", () => {
  it("routes Ramadan Hydration under Governed: funds review at 97%, levels 1–4 named from the directory, level 4 for co-funding and amount, then the principal", () => {
    const { outcome, rh } = submitted();
    expect(outcome.blocked).toBe(false);
    expect(outcome.routing.inputs).toMatchObject({ accountTier: "strategic", principalWorkspace: true });
    expect(outcome.routing.inputs.utilisationPct).toBeCloseTo(97.08, 2);
    expect([outcome.routing.fundsReview, outcome.routing.principalStep, outcome.result.funds.ruleIds]).toEqual([true, true, ["rule-gov-act-funds"]]);
    expect(rh.tradeActivity.levels.map((l) => [l.approverIds, l.escalationIds])).toEqual([
      [["ps-farah"], ["ps-khalid"]], [["ps-khalid"], ["ps-nadia"]], [["ps-nadia"], ["ps-tariq"]], [["ps-tariq"], ["ps-hessa"]]
    ]);
    expect(outcome.routing.snapshot.levels.map((l) => l.rowIds)).toEqual([["dir-01"], ["dir-06"], ["dir-11"], ["dir-16"]]);
    expect(outcome.result.plan.levels[3].ruleIds).toEqual(["rule-gov-act-l4-cofund", "rule-gov-act-l4-amount"]);
    expect(outcome.routing.explanation).toBe(
      "Funds review; L1 Key Account Lead: Farah Mansour; L2 Sales Manager: Khalid Nasser; L3 Sales Unit Head: Nadia Khoury; L4 Commercial Director: Tariq Al Mansoori; Principal approval"
    );
    expect(outcome.routing.levelNotes[0]).toBe("Level 1 · Key Account Lead: Farah Mansour (DIR-01, 2 scope matches, priority 100).");
    expect([outcome.routing.noMatchLevels, outcome.routing.hash, outcome.routing.trigger]).toEqual([[], routingHash(outcome.routing.snapshot), "submit"]);
    expect(outcome.nextStage).toBe("ACT.FUNDS");
  });

  it("refuses a submit the directory cannot route, naming the gap (no-match block)", () => {
    const w = buildSeedWorld();
    const rh = activity(w, "PRM-2027-0007");
    rh.tradeActivity.customerGroup = "food_service";
    const outcome = routeActivity(rh, w, NOW, { trigger: "submit", utilisationPct: 97 });
    expect([outcome.blocked, outcome.nextStage, outcome.routing.noMatchLevels]).toEqual([true, null, [1]]);
    expect(outcome.blockReasons).toEqual(["Key Account Lead for Central: no directory row matches. Submit is blocked."]);
  });

  it("keeps the activity where it is when an L1 scope edit re-routes it", () => {
    const { w, rh } = submitted();
    const l1 = at(rh, "ACT.L1");
    l1.plannedSpend = 600_000;
    expect(routeActivity(l1, w, NOW, { trigger: "l1_scope_edit", utilisationPct: 96.7 }).nextStage).toBe("ACT.L1");
  });
});

describe("re-verification at approval (P2: editable at Start, so every approval re-checks)", () => {
  it("lets the level's approver approve, and nobody else: not another level's approver, not the initiator", () => {
    const { w, rh } = submitted();
    const l1 = at(rh, "ACT.L1");
    expect(verifyActivityRouting(l1, w)).toEqual({ verdict: "ok", issues: [], driftLevels: [] });
    expect(verifyApproval(l1, w, "ps-farah")).toMatchObject({ allowed: true, level: 1, overdue: false, reasons: [], anomaly: null });
    expect(verifyApproval(l1, w, "ps-khalid").reasons).toEqual(["Khalid Nasser is not an approver of record for level 1."]);
    expect(verifyApproval(l1, w, "ps-rania").reasons).toEqual(["Rania Aziz is not an approver of record for level 1.", "Rania Aziz is the initiator."]);
    expect(verifyApproval(rh, w, "ps-farah").reasons).toEqual(["The activity is not at an approval level (ACT.FUNDS)."]);
  });

  it("refuses an approver field edited outside routing and raises the tamper anomaly", () => {
    const { w, rh } = submitted();
    const l1 = at(rh, "ACT.L1");
    l1.tradeActivity.levels[0] = { ...l1.tradeActivity.levels[0], approverIds: ["ps-omar"] };
    const check = verifyApproval(l1, w, "ps-omar");
    expect([check.allowed, check.verification.verdict, check.anomaly]).toEqual([false, "tampered", "routing_tampered"]);
    expect(check.verification.issues).toEqual(["Level 1 approvers differ from the routing record."]);
  });

  it("catches a consistent rewrite of the fields, Routing_JSON and its hash: the person has no directory row behind them (check-v2 #39)", () => {
    const { w, rh } = submitted();
    const l1 = at(rh, "ACT.L1");
    const routing = l1.tradeActivity.routing;
    if (routing === null) throw new Error("routed");
    const snapshot = { ...routing.snapshot, levels: routing.snapshot.levels.map((l) => (l.level === 1 ? { ...l, personIds: ["ps-omar"] } : l)) };
    l1.tradeActivity.routing = { ...routing, snapshot, hash: routingHash(snapshot) };
    l1.tradeActivity.levels[0] = { ...l1.tradeActivity.levels[0], approverIds: ["ps-omar"] };
    expect(verifyActivityRouting(l1, w)).toMatchObject({ verdict: "tampered", issues: ["Level 1: Omar Haddad is not backed by the directory rows recorded for Key Account Lead."] });
  });

  /** Rewrites the fields, Routing_JSON and its hash together, as someone with the native form open at Start or L1 could (P2 F1). */
  function rewrite(l: TradeActivity, edit: (s: RoutingSnapshot) => RoutingSnapshot, flags?: Partial<Pick<ActivityRouting, "fundsReview" | "principalStep">>): void {
    const routing = l.tradeActivity.routing;
    if (routing === null) throw new Error("routed");
    const snapshot = edit(routing.snapshot);
    l.tradeActivity.routing = { ...routing, ...flags, snapshot, hash: routingHash(snapshot) };
    l.tradeActivity.levels = l.tradeActivity.levels.map((slot) => {
      const rec = snapshot.levels.find((x) => x.level === slot.level);
      return { ...slot, approverIds: rec?.personIds ?? [], escalationIds: rec?.escalationPersonIds ?? [] };
    });
  }
  const level = (n: number, change: Partial<RoutingSnapshot["levels"][number]>) => (s: RoutingSnapshot): RoutingSnapshot => ({ ...s, levels: s.levels.map((l) => (l.level === n ? { ...l, ...change } : l)) });

  describe("a consistent rewrite of the fields, Routing_JSON and its hash is tampering, not drift (review: check-v2 #39)", () => {
    it("level 3 emptied at L2: the rules and directory of the routing day still give Nadia, and nothing recorded changed", () => {
      const { w, rh } = submitted();
      const l2 = at(rh, "ACT.L2");
      rewrite(l2, level(3, { status: "off", personIds: [], rowIds: [], escalationPersonIds: [] }));
      const check = verifyApproval(l2, w, "ps-khalid");
      expect([check.allowed, check.verification.verdict, check.anomaly]).toEqual([false, "tampered", "routing_tampered"]);
      expect(check.verification.issues).toEqual([
        "Level 3: the routing record names nobody, but the rules and directory in force on 2026-09-24 give Nadia Khoury, and nothing recorded has changed since."
      ]);
    });

    it("level 2 swapped to Grace on DIR-08: that row is the South's Sales Manager, not Central's", () => {
      const { w, rh } = submitted();
      const l2 = at(rh, "ACT.L2");
      rewrite(l2, level(2, { personIds: ["ps-grace"], rowIds: ["dir-08"] }));
      expect(verifyActivityRouting(l2, w)).toMatchObject({ verdict: "tampered", issues: ["Level 2: DIR-08 covers another scope than the activity (salesUnitId)."] });
      expect(verifyApproval(l2, w, "ps-grace").allowed).toBe(false);
    });

    it("level 2 swapped to Salma on her catch-all backup row: backed and in scope, but not who the routing day resolves", () => {
      const { w, rh } = submitted();
      const l2 = at(rh, "ACT.L2");
      rewrite(l2, level(2, { personIds: ["ps-salma"], rowIds: ["dir-09"] }));
      expect(verifyActivityRouting(l2, w).issues).toEqual([
        "Level 2: the routing record names Salma Rashed, but the rules and directory in force on 2026-09-24 give Khalid Nasser, and nothing recorded has changed since."
      ]);
    });

    it("level 3 handed to Salma through Nadia's cover, which only starts on 12 October", () => {
      const { w, rh } = submitted();
      const l2 = at(rh, "ACT.L2");
      rewrite(l2, level(3, { personIds: ["ps-salma"] }));
      expect(verifyActivityRouting(l2, w)).toMatchObject({ verdict: "tampered", issues: ["Level 3: the cover that would put Salma Rashed in for Sales Unit Head did not stand on 2026-09-24."] });
    });

    it("Funds_Review_Required or Principal_Approval_Required switched off in the form, alone or with the record and its hash", () => {
      const { w, rh } = submitted();
      const l1 = at(rh, "ACT.L1");
      const routing = l1.tradeActivity.routing;
      if (routing === null) throw new Error("routed");
      l1.tradeActivity.routing = { ...routing, principalStep: false };
      expect(verifyActivityRouting(l1, w).issues).toEqual(["Principal_Approval_Required differs from the routing record."]);
      l1.tradeActivity.routing = routing;
      rewrite(l1, (s) => ({ ...s, fundsReview: false, principalStep: false }), { fundsReview: false, principalStep: false });
      expect(verifyActivityRouting(l1, w)).toMatchObject({
        verdict: "tampered",
        issues: ["Funds review is off in the routing record, but the rules in force on 2026-09-24 require it.", "The principal step is off in the routing record, but the rules in force on 2026-09-24 require it."]
      });
    });

    it("a level-4 rule dropped from the record together with level 4", () => {
      const { w, rh } = submitted();
      const l1 = at(rh, "ACT.L1");
      rewrite(l1, (s) => level(4, { status: "off", personIds: [], rowIds: [], escalationPersonIds: [] })({ ...s, ruleIds: s.ruleIds.filter((id) => !id.startsWith("rule-gov-act-l4")) }));
      expect(verifyActivityRouting(l1, w).verdict).toBe("tampered");
    });

    it("is drift, not tampering, once a recorded row really changed, or a routing configuration change is on the activity log since routing", () => {
      const { w, rh } = submitted();
      const l2 = at(rh, "ACT.L2");
      rewrite(l2, level(2, { personIds: ["ps-salma"], rowIds: ["dir-09"] }));
      w.activity.push({ id: "act-x", at: "2026-09-25T10:00:00+04:00", actor: { kind: "human", personId: "ps-leena" }, action: "directoryRow.updated", recordRef: { kind: "directoryRow", id: "dir-06" }, summary: "Updated DIR-06", note: null });
      expect(verifyActivityRouting(l2, w)).toMatchObject({ verdict: "drift", driftLevels: [2] });
    });
  });

  it("asks for routing to run again after an L1 scope edit, then verifies the new routing", () => {
    const { w, rh } = submitted();
    const l1 = at(rh, "ACT.L1");
    l1.plannedSpend = 600_000;
    l1.tradeActivity.cofundingPct = 100;
    expect(verifyApproval(l1, w, "ps-farah").reasons).toEqual(["Changed since routing: co-funding, amount. Routing must run again."]);
    const again = routeActivity(l1, w, NOW, { trigger: "l1_scope_edit", utilisationPct: 96.67 });
    l1.tradeActivity = withRouting(l1.tradeActivity, again);
    // 100% co-funded and at most 500,000? No: 600,000 keeps level 4 required on amount alone.
    expect(again.result.plan.levels[3].ruleIds).toEqual(["rule-gov-act-l4-amount"]);
    expect(verifyApproval(l1, w, "ps-farah").allowed).toBe(true);
  });

  it("lets the routing of record stand when the directory changes after submit, with a note (frozen at submit)", () => {
    const { w, rh } = submitted();
    const dir01 = w.approverDirectory.find((r) => r.id === "dir-01");
    if (dir01 === undefined) throw new Error("seed");
    dir01.status = "retired";
    const check = verifyApproval(at(rh, "ACT.L1"), w, "ps-farah");
    expect([check.allowed, check.verification.verdict, check.verification.driftLevels]).toEqual([true, "drift", [1]]);
    expect(check.notes).toEqual(["Level 1 would now resolve to nobody: the directory changed since routing; the routing of record stands."]);
  });

  it("verifies the routing of record of every seeded activity that was submitted, and every recorded decision is by an approver of record", () => {
    const w = buildSeedWorld();
    const routed = w.promotions.filter(isTradeActivity).filter((p) => p.tradeActivity.routing !== null);
    expect(routed).toHaveLength(22);
    for (const p of routed) {
      expect(verifyActivityRouting(p, w), p.id).toEqual({ verdict: "ok", issues: [], driftLevels: [] });
      for (const slot of p.tradeActivity.levels.filter((s) => s.approvedById !== null)) expect(slot.approverIds, `${p.id} L${slot.level}`).toContain(slot.approvedById);
    }
  });
});

describe("the approval SLA and the overdue twin (P4)", () => {
  it("Winter Hair Rituals is past its level-2 deadline and waits for the Deadline Shepherd; Cash & Carry Ramadan Bulk is already in the twin", () => {
    const w = buildSeedWorld();
    expect(approvalSla(activity(w, "PRM-2026-0157"), w.policySettings, NOW)).toEqual({
      level: 2, enteredAt: "2026-09-17T10:30:00+04:00", dueAt: "2026-09-20T10:30:00+04:00", overdue: true, inTwin: false, twin: "ACT.L2_OD"
    });
    expect(approvalSla(activity(w, "PRM-2026-0157"), w.policySettings, "2026-09-19T09:00:00+04:00")?.overdue).toBe(false);
    const twin = activity(w, "PRM-2026-0166");
    expect(approvalSla(twin, w.policySettings, NOW)).toMatchObject({ level: 2, overdue: true, inTwin: true });
    expect(twin.tradeActivity.levels[1]).toMatchObject({ approverIds: ["ps-khalid"], escalationIds: ["ps-nadia"], slaBreached: true });
  });

  it("opens the twin to the escalation approver as well as the level's own; the primary step stays with the approvers", () => {
    const w = buildSeedWorld();
    expect(verifyApproval(activity(w, "PRM-2026-0166"), w, "ps-nadia")).toMatchObject({ allowed: true, level: 2, overdue: true });
    expect(verifyApproval(activity(w, "PRM-2026-0166"), w, "ps-khalid").allowed).toBe(true);
    expect(verifyApproval(activity(w, "PRM-2026-0157"), w, "ps-nadia").reasons).toEqual(["Nadia Khoury is not an approver of record for level 2."]);
    expect(verifyApproval(activity(w, "PRM-2026-0157"), w, "ps-grace").allowed).toBe(true);
  });
});

describe("the Phase 2 graph", () => {
  it("walks Ramadan Hydration from submit through funds review, levels 1–4 and the principal to approval, then Palmgate's portal acceptance and readiness", () => {
    const { rh } = submitted();
    const path: ActivityStageCode[] = ["ACT.REQ"];
    for (let s: ActivityStageCode | null = stageAfter(rh, "ACT.REQ"); s !== null && s !== "ACT.FIN"; s = stageAfter(rh, s)) path.push(s);
    expect(path).toEqual(["ACT.REQ", "ACT.FUNDS", "ACT.L1", "ACT.L2", "ACT.L3", "ACT.L4", "ACT.PRINCIPAL", "ACT.APPROVED", "ACT.ACCEPT", "ACT.READY", "ACT.EXEC"]);
    expect(stageAfter(rh, "ACT.L1_OD")).toBe("ACT.L2");
  });

  it("moves the seeded activities on: funds to their first level, the level to the principal, a return back to level 2, hold to execution", () => {
    const w = buildSeedWorld();
    const next = (id: string) => stageAfter(activity(w, id), activity(w, id).tradeActivity.stageCode);
    expect(["PRM-2026-0163", "PRM-2026-0157", "PRM-2026-0166", "PRM-2026-0172", "PRM-2026-0161", "PRM-2026-0152", "PRM-2026-0153", "PRM-2026-0158", "PRM-2026-0142"].map(next)).toEqual([
      "ACT.L2", "ACT.PRINCIPAL", "ACT.PRINCIPAL", "ACT.L2", "ACT.ACCEPT", "ACT.READY", "ACT.EXEC", "ACT.EXEC", "ACT.FIN"
    ]);
    expect(next("PRM-2026-0137")).toBeNull();
  });

  it("follows the conditions: bulk imports upload first, the pre-plan checkpoint, an offline account skips acceptance, a deduction-linked item jumps to finance", () => {
    const w = buildSeedWorld();
    const base = activity(w, "PRM-2026-0170");
    const variant = (over: Partial<TradeActivity["tradeActivity"]>): TradeActivity => ({ ...base, tradeActivity: { ...base.tradeActivity, ...over } });
    expect(stageAfter(variant({ activityOrigin: "bulk_import" }), "ACT.REQ")).toBe("ACT.UPLOAD");
    expect(stageAfter(variant({ principalCheckpoint: "both" }), "ACT.REQ")).toBe("ACT.PRE");
    expect(stageAfter(variant({ principalCheckpoint: "both" }), "ACT.PRE")).toBe("ACT.FUNDS");
    expect(stageAfter(variant({ customerEngagement: "notify_only", readinessRequired: false }), "ACT.APPROVED")).toBe("ACT.EXEC");
    expect(stageAfter(variant({ customerEngagement: "notify_only", activityStatus: "on_hold_by_customer", readinessRequired: false }), "ACT.APPROVED")).toBe("ACT.HOLD");
    expect(stageAfter(variant({ deduction: { ...base.tradeActivity.deduction, claimSource: "deduction" } }), "ACT.APPROVED")).toBe("ACT.FIN");
    expect(stageAfter(variant({ activityOrigin: "retroactive" }), "ACT.PRINCIPAL")).toBe("ACT.FIN");
  });

  it("sends back only to steps the activity passed (design §2.4)", () => {
    const { rh } = submitted();
    expect(sendBackTargets(rh, "ACT.L3")).toEqual(["ACT.L1", "ACT.L2", "ACT.REQ"]);
    expect(sendBackTargets(rh, "ACT.L4_OD")).toEqual(["ACT.L1", "ACT.L2", "ACT.L3", "ACT.REQ"]);
    expect(sendBackTargets(rh, "ACT.FUNDS")).toEqual(["ACT.REQ"]);
    const w = buildSeedWorld();
    expect(sendBackTargets(activity(w, "PRM-2026-0157"), "ACT.L2")).toEqual(["ACT.REQ"]);
    const bulk = activity(w, "PRM-2026-0157");
    bulk.tradeActivity.activityOrigin = "bulk_import";
    expect(sendBackTargets(bulk, "ACT.L2")).toEqual(["ACT.REQ", "ACT.UPLOAD"]);
    expect(sendBackTargets(bulk, "ACT.APPROVED")).toEqual([]);
  });

  it("skips the initiator and anyone already holding a level (segregation of duties on PG Person identity)", () => {
    const w = buildSeedWorld();
    const rh = activity(w, "PRM-2027-0007");
    rh.ownerId = "ps-farah";
    const blocked = routeActivity(rh, w, NOW, { trigger: "submit", utilisationPct: 97 });
    expect(blocked.blockReasons).toEqual(["Key Account Lead for Central: the only candidate, Farah Mansour, is the initiator. Submit is blocked."]);
    setPolicy(w, "routing.sod", "off");
    expect(routeActivity(rh, w, NOW, { trigger: "submit", utilisationPct: 97 }).levels[0].approverIds).toEqual(["ps-farah"]);
  });
});
